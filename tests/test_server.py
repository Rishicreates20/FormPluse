"""API tests with a fake analyzer (no MediaPipe/OpenCV needed)."""
import pytest

fastapi = pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

from server.app import create_app  # noqa: E402

FAKE_SUMMARY = {
    "exercise_type": "SQUAT", "valid_reps": 4, "partial_reps": 1, "good_form_reps": 3,
    "avg_rom_deg": 72.5, "avg_tempo_sec": 2.1, "time_under_tension_sec": 10.4, "form_score": 75.0,
    "fault_breakdown": {"FORWARD_LEAN": 1},
    "reps": [{"number": i, "valid": i != 3, "extreme_angle": 90.0, "rom_deg": 70.0, "duration_s": 2.0,
              "faults": []} for i in range(1, 6)],
    "form_events": [{"rep_number": 2, "fault_code": "FORWARD_LEAN", "severity": "red", "timestamp_ms": 4000}],
    "exercise_key": "squat", "frames": 300, "duration_s": 10.0,
}


def fake_analyzer(source, exercise, output, progress=None, **kw):
    if progress:
        progress(0.5, {"reps": 2, "partials": 0})
    with open(source, "rb") as f:
        broken = f.read() == b"broken"
    if broken:
        raise RuntimeError("Could not open video")
    with open(output, "wb") as f:
        f.write(b"\x00\x00\x00\x18ftypmp42")
    return dict(FAKE_SUMMARY, exercise_key=exercise)


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(analyzer=fake_analyzer, data_dir=tmp_path, run_inline=True))


def upload(client, name="set.mp4", exercise="squat", data=b"fakevideo"):
    return client.post("/api/analyses", files={"file": (name, data, "video/mp4")},
                       data={"exercise": exercise})


def test_health_and_exercises(client):
    assert client.get("/api/health").json()["ok"] is True
    keys = [e["key"] for e in client.get("/api/exercises").json()]
    assert keys == ["squat", "pushup", "curl", "lunge", "press", "rom"]


def test_upload_analyze_and_fetch(client):
    r = upload(client)
    assert r.status_code == 202
    a = r.json()
    assert a["status"] == "done" and a["summary"]["valid_reps"] == 4
    assert a["video_url"] == f"/api/analyses/{a['id']}/video"
    assert client.get(a["video_url"]).status_code == 200
    assert client.get(a["summary_url"]).json()["form_score"] == 75.0
    assert [x["id"] for x in client.get("/api/analyses").json()] == [a["id"]]


def test_stats_aggregate(client):
    upload(client)
    upload(client, exercise="press")
    s = client.get("/api/stats").json()
    assert s["sets"] == 2 and s["valid_reps"] == 8 and s["partial_reps"] == 2
    assert s["avg_form_score"] == 75.0
    assert s["faults"] == [{"code": "FORWARD_LEAN", "count": 2}]
    assert len(s["score_history"]) == 2


def test_failed_analysis_is_reported(client):
    a = upload(client, data=b"broken").json()
    assert a["status"] == "failed" and "Could not open" in a["error"]
    assert client.get("/api/stats").json()["sets"] == 0


def test_rejects_bad_input(client):
    assert upload(client, name="notes.txt").status_code == 415
    assert upload(client, exercise="deadlift").status_code == 422
    assert client.get("/api/analyses/../../etc").status_code == 404
    assert client.get("/api/analyses/" + "0" * 32).status_code == 404


def test_delete(client):
    a = upload(client).json()
    assert client.delete(f"/api/analyses/{a['id']}").status_code == 204
    assert client.get(f"/api/analyses/{a['id']}").status_code == 404


def test_samples_from_results_folder(client):
    samples = {s["key"]: s for s in client.get("/api/samples").json()}
    assert samples["lunge_walking"]["summary"]["valid_reps"] == 5
    assert samples["rom_shoulder_mobility"]["summary"]["exercise_type"] == "ROM"
    assert client.get("/api/samples/lunge_walking/video").status_code == 200
    assert client.get("/api/samples/nope/video").status_code == 404


def test_web_app_served(client):
    r = client.get("/", follow_redirects=False)
    assert r.status_code in (302, 307) and r.headers["location"] == "/app/index.html"
    assert "FormPulse" in client.get("/app/index.html").text
