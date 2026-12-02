"""FormPulse web API + web app.

Wraps the existing engine (fitspot.analyze.analyze_video) in a small REST API
and serves the browser UI from ../web. Run from the repo root:

    uvicorn server.app:app --reload           # http://localhost:8000

Configuration (environment variables):
    FORMPULSE_DATA           where uploads, annotated videos and summaries live (default ./data)
    FORMPULSE_MODEL          pose model: lite | full | heavy (default full)
    FORMPULSE_MAX_UPLOAD_MB  upload size limit in MB (default 200)
    FORMPULSE_CORS_ORIGINS   comma-separated origins allowed to call the API,
                             e.g. the Expo dev server (default *)
"""
from __future__ import annotations

import json
import os
import re
import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = Path(__file__).resolve().parent / "static"  # plain HTML/JS UI for the API
RESULTS_DIR = ROOT / "results"
DATA_DIR = Path(os.environ.get("FORMPULSE_DATA", ROOT / "data")).resolve()
MODEL = os.environ.get("FORMPULSE_MODEL", "full")
MAX_UPLOAD = int(float(os.environ.get("FORMPULSE_MAX_UPLOAD_MB", "200")) * 1024 * 1024)
CORS_ORIGINS = [o.strip() for o in os.environ.get("FORMPULSE_CORS_ORIGINS", "*").split(",") if o.strip()]

EXERCISES = {
    "squat": {"label": "Squat", "joint": "Knee angle"},
    "pushup": {"label": "Push-up", "joint": "Elbow angle"},
    "curl": {"label": "Bicep curl", "joint": "Elbow angle"},
    "lunge": {"label": "Lunge", "joint": "Front knee"},
    "press": {"label": "Shoulder press", "joint": "Elbow lockout"},
    "rom": {"label": "Range of motion", "joint": "All major joints, no reps"},
}
VIDEO_EXTS = {".mp4", ".webm", ".mov", ".m4v", ".avi", ".mkv"}
ID_RE = re.compile(r"^[0-9a-f]{32}$")

# The real-footage clips shipped in results/, described like the README table.
SAMPLES = {
    "lunge_walking": {"label": "Lunges", "title": "Walking dumbbell lunges", "exercise": "lunge",
                      "meta": "Phone, filmed from behind · 12.5 s"},
    "shoulder_press_seated": {"label": "Shoulder press", "title": "Seated dumbbell shoulder press",
                              "exercise": "press", "meta": "Front view · 20.6 s"},
    "rom_forward_fold": {"label": "Forward fold", "title": "Seated forward fold stretch", "exercise": "rom",
                         "meta": "Range of motion · 6.4 s"},
    "rom_shoulder_mobility": {"label": "Shoulder mobility", "title": "Standing dowel shoulder mobility",
                              "exercise": "rom", "meta": "4K portrait · range of motion · 22.1 s"},
}


def _default_analyzer(**kwargs) -> dict:
    # Imported lazily so the API (and its tests) start without MediaPipe/OpenCV loaded.
    from fitspot.analyze import analyze_video
    return analyze_video(**kwargs)


class Store:
    """Analyses on disk: DATA_DIR/analyses/<id>/{meta.json, input.*, annotated.mp4, summary.json}."""

    def __init__(self, root: Path):
        self.root = root / "analyses"
        self.root.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def dir(self, aid: str) -> Path:
        if not ID_RE.match(aid):
            raise HTTPException(404, "Analysis not found")
        return self.root / aid

    def read(self, aid: str) -> dict:
        p = self.dir(aid) / "meta.json"
        if not p.exists():
            raise HTTPException(404, "Analysis not found")
        with self._lock:
            return json.loads(p.read_text())

    def write(self, aid: str, meta: dict) -> None:
        d = self.dir(aid)
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / "meta.json.tmp"
        with self._lock:
            tmp.write_text(json.dumps(meta, indent=2))
            os.replace(tmp, d / "meta.json")

    def update(self, aid: str, **fields) -> dict:
        meta = self.read(aid)
        meta.update(fields)
        self.write(aid, meta)
        return meta

    def all(self) -> list[dict]:
        out = []
        for d in self.root.iterdir():
            if d.is_dir() and ID_RE.match(d.name) and (d / "meta.json").exists():
                try:
                    out.append(self.read(d.name))
                except (json.JSONDecodeError, HTTPException):
                    continue
        return sorted(out, key=lambda m: m.get("created_at", 0), reverse=True)

    def delete(self, aid: str) -> None:
        d = self.dir(aid)
        if not d.exists():
            raise HTTPException(404, "Analysis not found")
        shutil.rmtree(d)


def _public(meta: dict) -> dict:
    """What the API returns for an analysis."""
    aid = meta["id"]
    out = {k: meta.get(k) for k in ("id", "filename", "exercise", "status", "progress", "live",
                                    "error", "created_at", "finished_at", "summary")}
    out["exercise_label"] = EXERCISES.get(meta.get("exercise"), {}).get("label")
    out["video_url"] = f"/api/analyses/{aid}/video" if meta.get("has_video") else None
    out["summary_url"] = f"/api/analyses/{aid}/summary.json" if meta.get("summary") else None
    return out


def create_app(analyzer: Optional[Callable[..., dict]] = None, data_dir: Optional[Path] = None,
               run_inline: bool = False) -> FastAPI:
    """Build the app. Tests pass a fake ``analyzer`` and ``run_inline=True``."""
    analyzer = analyzer or _default_analyzer
    store = Store(Path(data_dir) if data_dir else DATA_DIR)
    executor = ThreadPoolExecutor(max_workers=1)  # pose estimation is CPU-heavy: one job at a time

    app = FastAPI(title="FormPulse API", version="1.0.0",
                  description="Rep counting and form checking for workout videos.")
    app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"],
                       allow_headers=["*"])

    def run_job(aid: str, src: Path, exercise: str, angles: str, side: str) -> None:
        store.update(aid, status="processing", progress=0.0)
        last = [0.0]

        def on_progress(frac: float, live: dict) -> None:
            now = time.monotonic()
            if now - last[0] > 0.5 or frac >= 1.0:
                last[0] = now
                store.update(aid, progress=round(frac, 3), live=live)

        out = store.dir(aid) / "annotated.mp4"
        try:
            summary = analyzer(source=str(src), exercise=exercise, output=str(out), model=MODEL,
                               side=side, angles=angles, progress=on_progress)
        except Exception as exc:  # report any engine failure to the client
            store.update(aid, status="failed", error=str(exc) or exc.__class__.__name__,
                         finished_at=time.time())
            return
        (store.dir(aid) / "summary.json").write_text(json.dumps(summary, indent=2))
        store.update(aid, status="done", progress=1.0, summary=summary, has_video=out.exists(),
                     finished_at=time.time())

    # -- API ---------------------------------------------------------------------
    @app.get("/api/health")
    def health():
        return {"ok": True, "model": MODEL}

    @app.get("/api/exercises")
    def exercises():
        return [{"key": k, **v} for k, v in EXERCISES.items()]

    @app.post("/api/analyses", status_code=202)
    async def create_analysis(file: UploadFile = File(...), exercise: str = Form("squat"),
                              angles: str = Form("3d"), side: str = Form("auto")):
        if exercise not in EXERCISES:
            raise HTTPException(422, f"exercise must be one of {list(EXERCISES)}")
        if angles not in ("3d", "2d") or side not in ("auto", "left", "right"):
            raise HTTPException(422, "angles must be 3d|2d and side auto|left|right")
        ext = Path(file.filename or "").suffix.lower()
        if ext not in VIDEO_EXTS:
            raise HTTPException(415, f"Upload a video file ({', '.join(sorted(VIDEO_EXTS))})")
        aid = uuid.uuid4().hex
        d = store.dir(aid)
        d.mkdir(parents=True)
        src = d / f"input{ext}"
        size = 0
        with src.open("wb") as fh:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_UPLOAD:
                    fh.close()
                    shutil.rmtree(d)
                    raise HTTPException(413, f"File is larger than {MAX_UPLOAD // (1024 * 1024)} MB")
                fh.write(chunk)
        meta = dict(id=aid, filename=Path(file.filename or "video").name[:200], exercise=exercise,
                    angles=angles, side=side, status="queued", progress=0.0, live=None,
                    error=None, created_at=time.time(), finished_at=None, summary=None,
                    has_video=False)
        store.write(aid, meta)
        if run_inline:
            run_job(aid, src, exercise, angles, side)
        else:
            executor.submit(run_job, aid, src, exercise, angles, side)
        return _public(store.read(aid))

    @app.get("/api/analyses")
    def list_analyses():
        return [_public(m) for m in store.all()]

    @app.get("/api/analyses/{aid}")
    def get_analysis(aid: str):
        return _public(store.read(aid))

    @app.get("/api/analyses/{aid}/video")
    def get_video(aid: str):
        meta = store.read(aid)
        p = store.dir(aid) / "annotated.mp4"
        if not meta.get("has_video") or not p.exists():
            raise HTTPException(404, "No annotated video for this analysis")
        return FileResponse(p, media_type="video/mp4")

    @app.get("/api/analyses/{aid}/summary.json")
    def get_summary(aid: str):
        meta = store.read(aid)
        if not meta.get("summary"):
            raise HTTPException(404, "Summary not ready")
        return FileResponse(store.dir(aid) / "summary.json", media_type="application/json",
                            filename=f"formpulse_{meta['exercise']}_{aid[:8]}.json")

    @app.delete("/api/analyses/{aid}", status_code=204)
    def delete_analysis(aid: str):
        meta = store.read(aid)
        if meta.get("status") in ("queued", "processing"):
            raise HTTPException(409, "Analysis is still running")
        store.delete(aid)

    @app.get("/api/stats")
    def stats():
        """Dashboard numbers across all finished rep-counting analyses."""
        done = [m for m in store.all() if m.get("status") == "done" and m.get("summary")]
        sets = [m for m in done if "valid_reps" in m["summary"]]
        valid = sum(m["summary"].get("valid_reps") or 0 for m in sets)
        partial = sum(m["summary"].get("partial_reps") or 0 for m in sets)
        scores = [m["summary"]["form_score"] for m in sets if m["summary"].get("form_score") is not None]
        tut = sum(m["summary"].get("time_under_tension_sec") or 0 for m in sets)
        faults: dict[str, int] = {}
        for m in sets:
            for code, n in (m["summary"].get("fault_breakdown") or {}).items():
                faults[code] = faults.get(code, 0) + n
        return {
            "analyses": len(done),
            "sets": len(sets),
            "valid_reps": valid,
            "partial_reps": partial,
            "avg_form_score": round(sum(scores) / len(scores), 1) if scores else None,
            "time_under_tension_sec": round(tut, 1),
            "faults": sorted(({"code": k, "count": v} for k, v in faults.items()),
                             key=lambda f: -f["count"]),
            "score_history": [{"id": m["id"], "exercise": m["exercise"], "created_at": m["created_at"],
                               "form_score": m["summary"].get("form_score")} for m in reversed(sets)],
        }

    @app.get("/api/samples")
    def samples():
        out = []
        for key, info in SAMPLES.items():
            js = RESULTS_DIR / f"{key}_summary.json"
            if not js.exists():
                continue
            out.append({"key": key, **info, "summary": json.loads(js.read_text()),
                        "video_url": f"/api/samples/{key}/video"
                        if (RESULTS_DIR / f"{key}.mp4").exists() else None})
        return out

    @app.get("/api/samples/{key}/video")
    def sample_video(key: str):
        if key not in SAMPLES or not (RESULTS_DIR / f"{key}.mp4").exists():
            raise HTTPException(404, "Sample not found")
        return FileResponse(RESULTS_DIR / f"{key}.mp4", media_type="video/mp4")

    # -- Web app -----------------------------------------------------------------
    @app.get("/", include_in_schema=False)
    def index():
        return RedirectResponse("/app/index.html")

    if WEB_DIR.exists():
        app.mount("/app", StaticFiles(directory=WEB_DIR, html=True), name="web")
    return app


app = create_app()
