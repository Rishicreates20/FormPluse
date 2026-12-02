"use client";
/* Settings: voice cues, camera view, theme, account and data. */
import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { deleteCloudHistory } from "@/lib/cloud";
import { clearHistory } from "@/lib/history";
import type { Settings, Theme } from "@/lib/settings";
import { ActionButton } from "../fp";

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="fp-seg micro" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="set-row">
      <div style={{ minWidth: 0 }}>
        <div className="body" style={{ fontWeight: 500 }}>{title}</div>
        {sub && <div className="fp-sub micro">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

export default function SettingsView({ settings, onChange, historyCount, user, onCleared }: {
  settings: Settings;
  onChange: (p: Partial<Settings>) => void;
  historyCount: number;
  user: User | null;
  onCleared: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const clear = async () => {
    setBusy(true);
    try {
      if (user) await deleteCloudHistory();
      clearHistory();
      onCleared();
      setMsg(user ? "History deleted · This device and cloud" : "History deleted · This device");
    } catch (e) {
      setMsg(`Delete failed · ${(e as Error).message}`);
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <main className="fp-wrap page page-narrow">
      <div className="page-head">
        <div>
          <div className="section-header fp-secondary">Preferences</div>
          <h1 className="title">Settings</h1>
        </div>
      </div>
      <div className="stack" style={{ gap: "var(--space-6)" }}>
        <section className="stack">
          <div className="section-header fp-secondary">Coaching</div>
          <div className="hist-list">
            <Row title="Voice cues" sub="Rep counts and form cues, one every 3 s at most">
              <Seg label="Voice cues" value={settings.voice ? "on" : "off"} onChange={(v) => onChange({ voice: v === "on" })} options={[{ value: "on", label: "TTS" }, { value: "off", label: "Muted" }]} />
            </Row>
            <Row title="Camera view" sub="Side reads depth and torso lean; front reads knee cave">
              <Seg label="Camera view" value={settings.view} onChange={(v) => onChange({ view: v })} options={[{ value: "side", label: "Side" }, { value: "front", label: "Front" }]} />
            </Row>
          </div>
        </section>

        <section className="stack">
          <div className="section-header fp-secondary">Appearance</div>
          <div className="hist-list">
            <Row title="Theme" sub="Live camera and Set Review stay obsidian">
              <Seg<Theme> label="Theme" value={settings.theme} onChange={(v) => onChange({ theme: v })} options={[{ value: "dark", label: "Obsidian" }, { value: "light", label: "Alabaster" }, { value: "system", label: "System" }]} />
            </Row>
          </div>
        </section>

        <section className="stack">
          <div className="section-header fp-secondary">Account</div>
          <div className="hist-list">
            <Row title={user ? user.email ?? "Signed in" : "Not signed in"} sub={user ? "Sets and settings sync to this account" : "Sign in to keep history across devices"}>
              <ActionButton variant="secondary" size="sm" href="#/account">
                {user ? "Account" : "Sign in"}
              </ActionButton>
            </Row>
          </div>
        </section>

        <section className="stack">
          <div className="section-header fp-secondary">Data</div>
          <div className="hist-list">
            <Row title="Workout history" sub={`${historyCount} sets${user ? " · this device and cloud" : " · this device"}`}>
              {confirm ? (
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  <ActionButton variant="ghost" size="compact" onClick={() => setConfirm(false)}>Keep</ActionButton>
                  <ActionButton variant="secondary" size="sm" onClick={clear} disabled={busy}>
                    {busy ? "Deleting" : "Delete all"}
                  </ActionButton>
                </div>
              ) : (
                <ActionButton variant="ghost" size="compact" onClick={() => setConfirm(true)} disabled={!historyCount}>
                  Delete history
                </ActionButton>
              )}
            </Row>
          </div>
          {msg && <div className="fp-note data" role="status">{msg}</div>}
          <div className="micro fp-secondary">General fitness feedback, not medical advice.</div>
        </section>
      </div>
    </main>
  );
}
