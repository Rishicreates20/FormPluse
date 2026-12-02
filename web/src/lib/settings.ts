/** Per-device preferences (localStorage, wrapped so private mode still works). */
import { DEFAULT_GOALS, type Goals } from "./progress";

export type Theme = "dark" | "light" | "system";

export interface Settings {
  voice: boolean;
  view: "side" | "front";
  theme: Theme;
  onboarded: boolean;
  /** Daily ring goals on the Progress page. */
  goals: Goals;
}

const KEY = "formpulse.settings.v1";
export const DEFAULT_SETTINGS: Settings = { voice: true, view: "side", theme: "dark", onboarded: false, goals: DEFAULT_GOALS };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : {};
    return { ...DEFAULT_SETTINGS, ...saved, goals: { ...DEFAULT_GOALS, ...(saved.goals ?? {}) } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    localStorage.setItem("formpulse.theme", s.theme);
  } catch {
    /* ignore */
  }
  if (typeof document !== "undefined") document.documentElement.dataset.theme = s.theme;
}
