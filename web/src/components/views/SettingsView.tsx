"use client";

import { clearHistory } from "@/lib/history";
import type { Settings, Theme } from "@/lib/settings";
import { Lock } from "../icons";
import { Card, Segmented, Toggle } from "../ui";

export default function SettingsView({
  settings, onChange, onCleared, historyCount,
}: { settings: Settings; onChange: (p: Partial<Settings>) => void; onCleared: () => void; historyCount: number }) {
  const themes: { value: Theme; label: string }[] = [
    { value: "dark", label: "Dark" },
    { value: "light", label: "Light" },
    { value: "system", label: "System" },
  ];
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <h1 className="font-display text-3xl font-semibold">Settings</h1>

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Appearance</h2>
        <div className="grid grid-cols-3 gap-3">
          {themes.map((t) => (
            <button
              key={t.value}
              onClick={() => onChange({ theme: t.value })}
              aria-pressed={settings.theme === t.value}
              className={`rounded-2xl border-2 p-2 text-left transition ${settings.theme === t.value ? "border-accent" : "border-transparent ring-1 ring-line-soft"} bg-surface`}
            >
              <ThemeSwatch theme={t.value} />
              <span className="mt-2 flex items-center justify-between px-1 pb-1 text-sm font-medium">
                {t.label}
                <span className={`h-4 w-4 rounded-full border-2 ${settings.theme === t.value ? "border-accent bg-accent" : "border-line"}`} />
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Dark is easiest on the eyes in a gym. Camera screens stay dark in every theme so cues are easy to read over video.</p>
      </section>

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Workout</h2>
        <Card className="divide-y divide-line-soft">
          <Row title="Spoken cues" sub="Rep counts and form tips out loud">
            <Toggle checked={settings.voice} onChange={(v) => onChange({ voice: v })} label="Spoken cues" />
          </Row>
          <Row title="Joint angles" sub="Measured in 3D, so camera distance doesn't skew them">
            <span className="text-sm text-muted">3D world</span>
          </Row>
          <Row title="Default camera view">
            <Segmented size="sm" value={settings.view} onChange={(v) => onChange({ view: v })} options={[{ value: "side", label: "Side" }, { value: "front", label: "Front" }]} />
          </Row>
        </Card>
      </section>

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Privacy</h2>
        <Card className="divide-y divide-line-soft">
          <div className="flex items-center gap-3 px-4 py-3.5 text-sm text-fg-2">
            <Lock size={16} /> Video is processed on this device only
          </div>
          <button
            className="w-full px-4 py-3.5 text-left text-sm font-medium text-fault-text disabled:opacity-50"
            disabled={!historyCount}
            onClick={() => {
              if (window.confirm(`Delete all ${historyCount} saved sets from this device?`)) {
                clearHistory();
                onCleared();
              }
            }}
          >
            Delete workout history{historyCount ? ` (${historyCount} sets)` : ""}
          </button>
        </Card>
      </section>

      <p className="text-xs leading-relaxed text-muted">
        FormPulse gives general fitness feedback and is not medical advice. Stop if you feel pain, and check with a qualified professional before starting a new programme.
      </p>
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
      <div>
        <div className="font-medium">{title}</div>
        {sub && <div className="text-xs text-muted">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

function ThemeSwatch({ theme }: { theme: Theme }) {
  const dark = <div className="h-full w-full rounded-lg bg-[#0b0e13] p-2"><div className="h-1.5 w-8 rounded bg-[#c8f04a]" /><div className="mt-1.5 h-1.5 w-12 rounded bg-[#2a3240]" /></div>;
  const light = <div className="h-full w-full rounded-lg bg-[#f4f5f1] p-2"><div className="h-1.5 w-8 rounded bg-[#3f6600]" /><div className="mt-1.5 h-1.5 w-12 rounded bg-[#dcdfd6]" /></div>;
  return (
    <div className="flex h-16 overflow-hidden rounded-lg ring-1 ring-line-soft">
      {theme === "dark" ? dark : theme === "light" ? light : (<><div className="w-1/2">{light}</div><div className="w-1/2">{dark}</div></>)}
    </div>
  );
}
