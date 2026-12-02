/** Per-device preferences (localStorage, wrapped so private mode still works). */
export type Theme = "dark" | "light" | "system";

export interface Settings {
  voice: boolean;
  view: "side" | "front";
  theme: Theme;
  onboarded: boolean;
}

const KEY = "formpulse.settings.v1";
export const DEFAULT_SETTINGS: Settings = { voice: true, view: "side", theme: "dark", onboarded: false };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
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
