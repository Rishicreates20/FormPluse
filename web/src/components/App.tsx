"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { ExerciseChoice } from "@/lib/telemetry";
import { loadHistory, saveRecord, type SetRecord } from "@/lib/history";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "@/lib/settings";
import { loadProfile, pushSet, saveProfile, syncHistory, type Profile } from "@/lib/cloud";
import { supabase } from "@/lib/supabase";
import { AppBar, StatusPill, Wordmark } from "./fp";
import Home from "./views/Home";
import Live from "./views/Live";
import Review from "./views/Review";
import VideoCheck from "./views/VideoCheck";
import History from "./views/History";
import Progress from "./views/Progress";
import SettingsView from "./views/SettingsView";
import Account from "./views/Account";
import Plans, { PlanEditor } from "./views/Plans";
import Workout from "./views/Workout";

export type Route =
  | { name: "home" }
  | { name: "live"; exercise?: ExerciseChoice }
  | { name: "upload" }
  | { name: "history" }
  | { name: "progress" }
  | { name: "settings" }
  | { name: "account" }
  | { name: "summary"; id: string }
  | { name: "plans" }
  | { name: "plan-edit"; id?: string }
  | { name: "workout"; planId: string };

const EXERCISE_IDS = ["squat", "pushup", "curl", "press", "lunge", "auto"];

export function parseHash(hash: string): Route {
  const [name, arg, arg2] = hash.replace(/^#\/?/, "").split("/");
  switch (name) {
    case "plans":
    case "workouts":
      if (arg === "new") return { name: "plan-edit" };
      if (arg === "edit" && arg2) return { name: "plan-edit", id: decodeURIComponent(arg2) };
      return { name: "plans" };
    case "workout":
      return arg ? { name: "workout", planId: decodeURIComponent(arg) } : { name: "plans" };
    case "live":
    case "session":
    case "train":
      return { name: "live", exercise: EXERCISE_IDS.includes(arg) ? (arg as ExerciseChoice) : undefined };
    case "upload":
    case "analyze":
      return { name: "upload" };
    case "history":
      return { name: "history" };
    case "dashboard":
    case "progress":
    case "stats":
      return { name: "progress" };
    case "settings":
      return { name: "settings" };
    case "account":
    case "signin":
      return { name: "account" };
    case "summary":
      return arg ? { name: "summary", id: arg } : { name: "history" };
    default:
      return { name: "home" };
  }
}

export const href = (r: Route) =>
  r.name === "plan-edit" ? (r.id ? `#/plans/edit/${r.id}` : "#/plans/new") : r.name === "workout" ? `#/workout/${r.planId}` : r.name === "home" ? "#/" : r.name === "live" ? `#/live${r.exercise ? "/" + r.exercise : ""}` : r.name === "summary" ? `#/summary/${r.id}` : `#/${r.name}`;

export function go(r: Route) {
  window.location.hash = href(r);
}

export const NAV = [
  { label: "Live", href: "#/live" },
  { label: "Plans", href: "#/plans" },
  { label: "Upload", href: "#/upload" },
  { label: "Progress", href: "#/progress" },
  { label: "History", href: "#/history" },
  { label: "Settings", href: "#/settings" },
];

export type SyncState = "off" | "syncing" | "synced" | "error";

export default function App() {
  const [route, setRoute] = useState<Route | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<SetRecord[]>([]);
  const [pending, setPending] = useState<SetRecord | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sync, setSync] = useState<SyncState>("off");
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    document.documentElement.dataset.theme = s.theme;
    setHistory(loadHistory());
    const onHash = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Accounts: restore the session, then merge this browser's history with the cloud.
  useEffect(() => {
    const db = supabase();
    if (/[?&#]error(_description)?=/.test(window.location.search + window.location.hash)) setRoute({ name: "account" });
    let fromEmailLink = /[?&](code|token_hash)=/.test(window.location.search);
    const onUser = async (u: User | null) => {
      if (u && fromEmailLink) {
        fromEmailLink = false;
        window.history.replaceState(null, "", "/#/account");
        setRoute({ name: "account" });
      }
      const prev = userRef.current;
      userRef.current = u;
      setUser(u);
      if (!u) {
        setProfile(null);
        setSync("off");
        return;
      }
      if (prev?.id === u.id) return;
      setSync("syncing");
      try {
        setHistory(await syncHistory(u));
        const p = await loadProfile(u);
        setProfile(p);
        if (p?.settings && Object.keys(p.settings).length) {
          setSettings((cur) => {
            const next = { ...cur, ...p.settings, onboarded: true };
            saveSettings(next);
            return next;
          });
        }
        setSync("synced");
      } catch (e) {
        console.warn("FormPulse: sync failed", e);
        setSync("error");
      }
    };
    db.auth.getSession().then(({ data }) => onUser(data.session?.user ?? null));
    const { data: sub } = db.auth.onAuthStateChange((_evt, session) => {
      // Defer: supabase-js warns against awaiting its calls inside this callback.
      setTimeout(() => onUser(session?.user ?? null), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      const u = userRef.current;
      if (u) {
        const { voice, view, theme, goals } = next;
        saveProfile(u, { settings: { voice, view, theme, goals } }).catch(() => undefined);
      }
      return next;
    });
  }, []);

  const save = useCallback(async (rec: SetRecord) => {
    saveRecord(rec);
    setHistory(loadHistory());
    const u = userRef.current;
    if (u) {
      setSync("syncing");
      const ok = await pushSet(rec, u);
      if (ok) saveRecord({ ...rec, synced: true });
      setHistory(loadHistory());
      setSync(ok ? "synced" : "error");
    }
  }, []);

  if (!route) return <div style={{ minHeight: "100dvh", background: "var(--bg-canvas)" }} />;

  if (route.name === "live") {
    const today = Date.now() - 12 * 3600_000;
    return (
      <Live
        key={(route.exercise ?? "pick") + (pending?.id ?? "")}
        exercise={route.exercise}
        settings={settings}
        setNumberFor={(id) => history.filter((r) => r.exercise === id && r.source === "camera" && r.createdAt > today).length + 1}
        onSettings={updateSettings}
        onExit={() => go({ name: "home" })}
        onDone={(rec) => {
          setPending(rec);
          go({ name: "summary", id: rec.id });
        }}
      />
    );
  }

  if (route.name === "workout") {
    return (
      <Workout
        key={route.planId}
        planId={route.planId}
        settings={settings}
        user={user}
        onSettings={updateSettings}
        onSaveSet={save}
        onExit={() => go({ name: "plans" })}
      />
    );
  }

  if (route.name === "summary") {
    const rec = pending?.id === route.id ? pending : history.find((r) => r.id === route.id) ?? null;
    const saved = rec ? history.some((r) => r.id === rec.id) : false;
    return (
      <Review
        record={rec}
        saved={saved}
        synced={!!(rec && history.find((r) => r.id === rec.id)?.synced)}
        signedIn={!!user}
        onSave={() => rec && save(rec)}
        onNext={() => {
          if (rec && !saved && rec.source === "camera") save(rec);
          setPending(null);
          go(rec?.source === "file" ? { name: "upload" } : { name: "live", exercise: rec?.exercise });
        }}
      />
    );
  }

  let body: React.ReactNode;
  let active = "";
  switch (route.name) {
    case "home":
      body = <Home />;
      break;
    case "upload":
      active = "Upload";
      body = <VideoCheck settings={settings} onSave={save} signedIn={!!user} />;
      break;
    case "history":
      active = "History";
      body = <History history={history} signedIn={!!user} sync={sync} />;
      break;
    case "progress":
      active = "Progress";
      body = <Progress history={history} signedIn={!!user} sync={sync} goals={settings.goals} onGoals={(goals) => updateSettings({ goals })} />;
      break;
    case "plans":
      active = "Plans";
      body = <Plans user={user} />;
      break;
    case "plan-edit":
      active = "Plans";
      body = <PlanEditor key={route.id ?? "new"} planId={route.id} user={user} />;
      break;
    case "settings":
      active = "Settings";
      body = <SettingsView settings={settings} onChange={updateSettings} historyCount={history.length} user={user} onCleared={() => setHistory([])} />;
      break;
    case "account":
      active = "Account";
      body = <Account user={user} profile={profile} sync={sync} historyCount={history.length} onProfile={setProfile} />;
      break;
  }

  const accountLabel = user ? (profile?.display_name || user.email?.split("@")[0] || "Account") : "Sign in";
  return (
    <div className="fp-has-tabs">
      <AppBar
        active={active}
        links={NAV}
        ctaHref="#/live"
        extra={
          <a className="fp-appbar-account micro" href="#/account" aria-current={route.name === "account" ? "page" : undefined}>
            {user ? <span className={`fp-dot ${sync === "error" ? "fp-dot-warn" : "fp-dot-valid"}`} aria-hidden="true" /> : null}
            {accountLabel.length > 14 ? accountLabel.slice(0, 13) + "…" : accountLabel}
          </a>
        }
      />
      {body}
      <footer className="fp-foot">
        <div className="fp-wrap micro">
          <Wordmark />
          <span>MVP v1.0 · Squat · Push-up · Curl · Shoulder press · Lunge</span>
          <StatusPill label="ON-DEVICE" monoValue="60 FPS" />
        </div>
      </footer>
      <nav className="fp-tabs micro" aria-label="Primary">
        {[{ label: "Home", href: "#/" }, ...NAV].map((l) => (
          <a key={l.label} href={l.href} aria-current={l.label === active || (l.label === "Home" && route.name === "home") ? "page" : undefined}>
            {l.label}
          </a>
        ))}
      </nav>
    </div>
  );
}
