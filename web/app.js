/* FormPulse web app: theme, navigation, API client and shared renderers. */
(function () {
  "use strict";

  // ---- Theme (dark | light | system), saved per browser ------------------------
  var THEME_KEY = "fp-theme";
  function storedTheme() {
    try { return localStorage.getItem(THEME_KEY) || "dark"; } catch (e) { return "dark"; }
  }
  function resolveTheme(t) {
    if (t === "system") {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    return t === "light" ? "light" : "dark";
  }
  function applyTheme(t) {
    document.documentElement.dataset.theme = resolveTheme(t);
  }
  function setTheme(t) {
    try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* private mode: theme lasts this page only */ }
    applyTheme(t);
  }
  applyTheme(storedTheme());
  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", function () {
      if (storedTheme() === "system") applyTheme("system");
    });
  }

  // ---- Helpers -------------------------------------------------------------------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, digits, unit) {
    if (v == null || isNaN(v)) return "–";
    return Number(v).toFixed(digits == null ? 0 : digits) + (unit || "");
  }
  function ago(ts) {
    if (!ts) return "";
    var d = new Date(ts * 1000), now = new Date();
    var days = Math.floor((now - d) / 86400000);
    if (days < 1 && d.getDate() === now.getDate()) return "Today";
    if (days < 2) return "Yesterday";
    if (days < 7) return d.toLocaleDateString(undefined, { weekday: "short" });
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  var FAULTS = {
    SHALLOW_DEPTH: "Shallow depth", FORWARD_LEAN: "Forward lean", KNEE_VALGUS: "Knee cave",
    HIP_SAG: "Hip sag", HIP_PIKE: "Hip pike", INCOMPLETE_CONTRACTION: "Incomplete contraction",
    ELBOW_DRIFT: "Elbow drift", BODY_SWING: "Body swing", TORSO_LEAN: "Torso lean",
    INCOMPLETE_LOCKOUT: "Incomplete lockout", LUMBAR_HYPEREXTENSION: "Leaning back"
  };
  function faultLabel(code) {
    return FAULTS[code] || String(code).toLowerCase().replace(/_/g, " ").replace(/^./, function (c) { return c.toUpperCase(); });
  }
  var EXERCISE_LABELS = { squat: "Squat", pushup: "Push-up", curl: "Bicep curl", lunge: "Lunge", press: "Shoulder press", rom: "Range of motion" };

  // ---- API -----------------------------------------------------------------------
  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (body) {
        if (!r.ok) throw new Error((body && body.detail) || ("Request failed (" + r.status + ")"));
        return body;
      });
    });
  }

  // ---- Navigation --------------------------------------------------------------
  var ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    upload: '<path d="M7 4v16l13-8z"/>',
    samples: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4-2.5z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'
  };
  var NAV = [
    ["dashboard", "Dashboard", "index.html"],
    ["upload", "Analyze a video", "upload.html"],
    ["samples", "Real results", "samples.html"],
    ["settings", "Settings", "settings.html"]
  ];
  var LOGO = '<svg class="brand-mark" width="30" height="30" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8"/><path d="M5 15h4l2-5 4 10 2-5h6" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function renderNav() {
    var el = document.getElementById("nav");
    if (!el) return;
    var page = document.body.dataset.page;
    el.innerHTML =
      '<a class="brand" href="index.html">' + LOGO + "FormPulse</a>" +
      '<nav class="nav" aria-label="Main">' + NAV.map(function (n) {
        return '<a href="' + n[2] + '"' + (n[0] === page ? ' aria-current="page"' : "") + '>' +
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[n[0]] + "</svg>" + n[1] + "</a>";
      }).join("") + "</nav>" +
      '<p class="side-note">Pose estimation runs on your own server. Videos never leave it.</p>';
  }

  // ---- Shared summary renderer (results + real results) --------------------------
  function scoreRing(score) {
    var c = 2 * Math.PI * 48, s = score == null ? 0 : Math.max(0, Math.min(100, score));
    return '<svg class="score-ring" width="112" height="112" viewBox="0 0 112 112" role="img" aria-label="Form score ' + num(score) + ' out of 100">' +
      '<circle class="bg" cx="56" cy="56" r="48" fill="none" stroke-width="10"/>' +
      '<circle class="fg" cx="56" cy="56" r="48" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + (c * s / 100).toFixed(1) + " " + c.toFixed(1) + '" transform="rotate(-90 56 56)"/>' +
      '<text x="56" y="62" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-size="30" font-weight="700">' + num(score) + "</text></svg>";
  }

  function renderSummary(s) {
    if (!s) return "";
    if (s.joints) return renderRom(s);
    var reps = s.reps || [];
    var faults = Object.keys(s.fault_breakdown || {}).map(function (k) { return [k, s.fault_breakdown[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; });
    var repsForFault = {};
    (s.form_events || []).forEach(function (e) {
      var list = (repsForFault[e.fault_code] = repsForFault[e.fault_code] || []);
      if (list.indexOf(e.rep_number) < 0) list.push(e.rep_number);
    });
    var maxRom = Math.max.apply(null, reps.map(function (r) { return r.rom_deg || 0; }).concat([1]));
    var html =
      '<div class="card score">' + scoreRing(s.form_score) +
      '<div class="stat-list">' +
      '<div><span class="muted">Valid reps</span><strong class="good">' + num(s.valid_reps) + "</strong></div>" +
      '<div><span class="muted">Partial reps</span><strong class="partial">' + num(s.partial_reps) + "</strong></div>" +
      '<div><span class="muted">Clean reps</span><strong>' + num(s.good_form_reps) + "</strong></div>" +
      '<div><span class="muted">Faults flagged</span><strong class="fault">' + (s.form_events || []).length + "</strong></div>" +
      "</div></div>" +
      '<div class="mini-grid">' +
      '<div class="mini"><span class="label">Avg ROM</span><span class="value">' + num(s.avg_rom_deg, 1, "°") + "</span></div>" +
      '<div class="mini"><span class="label">Tempo</span><span class="value">' + num(s.avg_tempo_sec, 2, " s") + "</span></div>" +
      '<div class="mini"><span class="label">Under tension</span><span class="value">' + num(s.time_under_tension_sec, 1, " s") + "</span></div>" +
      "</div>";
    if (reps.length) {
      html += '<div class="card"><h2>Rep by rep</h2>' +
        '<div class="reps" role="img" aria-label="Range of motion for each of ' + reps.length + ' reps">' +
        reps.map(function (r) {
          return '<span class="' + (r.valid ? "" : "partial-rep") + '" style="height:' + Math.max(6, r.rom_deg / maxRom * 100).toFixed(0) + '%" title="Rep ' + r.number + ": " + num(r.rom_deg, 1, "°") + ' ROM"></span>';
        }).join("") + "</div>" +
        '<div class="legend"><span><i style="background:var(--good)"></i>Full rep</span><span><i style="background:var(--partial)"></i>Partial rep</span><span>Bar height = range of motion</span></div></div>';
    }
    html += '<div class="card"><h2>What to work on</h2>' + (faults.length ? faults.map(function (f) {
      var r = repsForFault[f[0]] || [];
      return '<div class="fault-item"><span><strong>' + esc(faultLabel(f[0])) + "</strong><br><span class=\"muted\" style=\"font-size:13px\">" +
        (r.length ? "Reps " + r.join(", ") : "") + '</span></span><span class="count">×' + f[1] + "</span></div>";
    }).join("") : '<p class="muted" style="margin:0">No form faults flagged. Clean set.</p>') + "</div>";
    return html;
  }

  function renderRom(s) {
    var joints = Object.keys(s.joints || {});
    return '<div class="card"><h2>Joint ranges</h2><p class="muted" style="margin:0;font-size:13px">' + num(s.frames_tracked) + " frames tracked. Track spans 0° to 180°.</p>" +
      joints.map(function (k) {
        var j = s.joints[k];
        return '<div class="bar-row"><div class="top"><span style="text-transform:capitalize">' + esc(k) + "</span><strong>" +
          num(j.min_deg, 1, "°") + " – " + num(j.max_deg, 1, "°") + '</strong></div><div class="bar"><span style="left:' +
          (j.min_deg / 180 * 100).toFixed(1) + "%;width:" + Math.max(0.8, j.range_deg / 180 * 100).toFixed(1) + '%"></span></div></div>';
      }).join("") + "</div>";
  }

  window.FP = {
    api: api, esc: esc, num: num, ago: ago, faultLabel: faultLabel, EXERCISE_LABELS: EXERCISE_LABELS,
    storedTheme: storedTheme, setTheme: setTheme, renderSummary: renderSummary
  };
  document.addEventListener("DOMContentLoaded", renderNav);
})();
