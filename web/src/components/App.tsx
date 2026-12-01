"use client";

import { useCallback, useEffect, useState } from "react";
import type { ExerciseId } from "@/lib/exercises";
import { loadHistory, saveRecord, type SetRecord } from "@/lib/history";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "@/lib/settings";
import { Bars, Calendar, Film, Gear, Grid, Pulse } from "./icons";
import { Logo } from "./ui";
import Onboarding from "./views/Onboarding";
import Train from "./views/Train";
import LiveSession from "./views/LiveSession";
import Summary from "./views/Summary";
import History from "./views/History";
import Dashboard from "./views/Dashboard";
import Analyze from "./views/Analyze";
import SettingsView from "./views/SettingsView";

export type Route =
  | { name: "welcome" }
  | { name: "train" }
  | { name: "dashboard" }
  | { name: "history" }
  | { name: "analyze" }
  | { name: "settings" }
  | { name: "session"; exercise: ExerciseId }
  | { name: "summary"; id: string };

export function parseHash(hash: string): Route | null {
  const [name, arg] = hash.replace(/^#\/?/, "").split("/");
  switch (name) {
    case "welcome": case "train": case "dashboard": case "history": case "analyze": case "settings":
      return { name } as Route;
    case "progress":
      return { name: "dashboard" };
    case "session":
      return arg ? { name: "session", exercise: arg as ExerciseId } : { name: "train" };
    case "summary":
      return arg ? { name: "summary", id: arg } : { name: "history" };
    default:
      return null;
  }
}

export const href = (r: Route) =>
  r.name === "session" ? `#/session/${r.exercise}` : r.name === "summary" ? `#/summary/${r.id}` : `#/${r.name}`;

export function go(r: Route) {
  window.location.hash = href(r);
}

export default function App() {
  const [route, setRoute] = useState<Route | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<SetRecord[]>([]);
  const [pending, setPending] = useState<SetRecord | null>(null);
  const [exercise, setExercise] = useState<ExerciseId>("squat");

  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    document.documentElement.dataset.theme = s.theme;
    setHistory(loadHistory());
    const onHash = () => {
      const r = parseHash(window.location.hash);
      if (r) setRoute(r);
      else {
        const wide = window.matchMedia("(min-width: 1024px)").matches;
        const first: Route = !s.onboarded ? { name: "welcome" } : wide ? { name: "dashboard" } : { name: "train" };
        window.history.replaceState(null, "", href(first));
        setRoute(first);
      }
      window.scrollTo(0, 0);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const save = useCallback((rec: SetRecord) => {
    saveRecord(rec);
    setHistory(loadHistory());
  }, []);

  if (!route) return <div className="min-h-dvh bg-bg" />;

  if (route.name === "welcome") {
    return (
      <Onboarding
        onDone={(next) => {
          updateSettings({ onboarded: true });
          go(next === "analyze" ? { name: "analyze" } : { name: "train" });
        }}
      />
    );
  }

  if (route.name === "session") {
    return (
      <LiveSession
        key={route.exercise + (pending?.id ?? "")}
        exercise={route.exercise}
        settings={settings}
        setNumber={history.filter((r) => r.exercise === route.exercise && r.createdAt > Date.now() - 86400000 * 0.5).length + 1}
        onSettings={updateSettings}
        onExit={() => go({ name: "train" })}
        onDone={(rec) => {
          setPending(rec);
          go({ name: "summary", id: rec.id });
        }}
      />
    );
  }

  const rec = route.name === "summary" ? (pending?.id === route.id ? pending : history.find((r) => r.id === route.id) ?? null) : null;
  const saved = rec ? history.some((r) => r.id === rec.id) : false;

  let body: React.ReactNode;
  switch (route.name) {
    case "train":
      body = <Train history={history} exercise={exercise} setExercise={setExercise} />;
      break;
    case "dashboard":
      body = <Dashboard history={history} />;
      break;
    case "history":
      body = <History history={history} />;
      break;
    case "analyze":
      body = <Analyze settings={settings} history={history} onSave={save} />;
      break;
    case "settings":
      body = (
        <SettingsView
          settings={settings}
          onChange={updateSettings}
          onCleared={() => setHistory([])}
          historyCount={history.length}
        />
      );
      break;
    case "summary":
      body = rec ? (
        <Summary
          record={rec}
          saved={saved}
          onSave={() => save(rec)}
          onNext={() => {
            if (!saved && rec.source === "camera") save(rec);
            setPending(null);
            go(rec.source === "camera" ? { name: "session", exercise: rec.exercise } : { name: "analyze" });
          }}
        />
      ) : (
        <p className="p-6 text-muted">That set isn&apos;t in your history on this device.</p>
      );
      break;
  }

  return <Shell route={route}>{body}</Shell>;
}

// ---------------------------------------------------------------------------

const SIDE_NAV: { route: Route; label: string; icon: typeof Grid; match: Route["name"][] }[] = [
  { route: { name: "dashboard" }, label: "Dashboard", icon: Grid, match: ["dashboard"] },
  { route: { name: "train" }, label: "Live session", icon: Pulse, match: ["train"] },
  { route: { name: "history" }, label: "History", icon: Calendar, match: ["history", "summary"] },
  { route: { name: "analyze" }, label: "Upload video", icon: Film, match: ["analyze"] },
  { route: { name: "settings" }, label: "Settings", icon: Gear, match: ["settings"] },
];

const TAB_NAV: typeof SIDE_NAV = [
  { route: { name: "train" }, label: "Train", icon: Pulse, match: ["train"] },
  { route: { name: "history" }, label: "History", icon: Calendar, match: ["history", "summary"] },
  { route: { name: "dashboard" }, label: "Progress", icon: Bars, match: ["dashboard"] },
  { route: { name: "analyze" }, label: "Video", icon: Film, match: ["analyze"] },
];

function Shell({ route, children }: { route: Route; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-1 border-r border-line-soft bg-side px-4 py-6 lg:flex">
        <a href="#/dashboard" className="mb-6 px-2">
          <Logo />
        </a>
        {SIDE_NAV.map((n) => {
          const active = n.match.includes(route.name);
          return (
            <a
              key={n.label}
              href={href(n.route)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition ${
                active ? "bg-sel font-semibold text-accent-text" : "text-fg-2 hover:bg-surface hover:text-fg"
              }`}
            >
              <n.icon size={20} />
              {n.label}
            </a>
          );
        })}
        <p className="mt-6 px-2 text-xs leading-relaxed text-muted">Pose estimation runs in your browser. No video is uploaded.</p>
        <p className="mt-auto px-2 text-xs leading-relaxed text-muted">
          FormPulse gives general fitness feedback and is not medical advice.
        </p>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line-soft bg-side/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {TAB_NAV.map((n) => {
          const active = n.match.includes(route.name);
          return (
            <a
              key={n.label}
              href={href(n.route)}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "font-semibold text-accent-text" : "text-muted"}`}
            >
              <n.icon size={22} />
              {n.label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
