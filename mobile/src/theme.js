import { createContext, useContext } from 'react';

// Same tokens as the design canvas and the web app.
export const palettes = {
  dark: {
    mode: 'dark',
    bg: '#0B0E13', surface: '#151A22', surface2: '#1E2530', line: '#2A3240', nav: '#11151C',
    text: '#F2F5F8', text2: '#C9D1DB', muted: '#9AA6B5',
    accent: '#C8F04A', accentText: '#C8F04A', onAccent: '#0B0E13', sel: '#1B2210',
    good: '#C8F04A', partial: '#FFB547', partialText: '#FFB547', fault: '#FF7A66', faultText: '#FF7A66',
    track: '#222A35',
  },
  light: {
    mode: 'light',
    bg: '#F4F5F1', surface: '#FFFFFF', surface2: '#EEF0EA', line: '#DCDFD6', nav: '#FFFFFF',
    text: '#12161C', text2: '#3F4854', muted: '#566070',
    accent: '#C8F04A', accentText: '#3F6600', onAccent: '#12161C', sel: '#EEF8D2',
    good: '#3F6600', partial: '#E39A1E', partialText: '#8F5A00', fault: '#D9533F', faultText: '#B8382A',
    track: '#EBEDE6',
  },
};

export const AppContext = createContext(null);

export function useApp() {
  return useContext(AppContext);
}

export const EXERCISES = [
  { key: 'squat', label: 'Squat', joint: 'Knee angle' },
  { key: 'pushup', label: 'Push-up', joint: 'Elbow angle' },
  { key: 'curl', label: 'Bicep curl', joint: 'Elbow angle' },
  { key: 'lunge', label: 'Lunge', joint: 'Front knee' },
  { key: 'press', label: 'Shoulder press', joint: 'Elbow lockout' },
  { key: 'rom', label: 'Range of motion', joint: 'Stretch, no reps' },
];

const FAULTS = {
  SHALLOW_DEPTH: 'Shallow depth', FORWARD_LEAN: 'Forward lean', KNEE_VALGUS: 'Knee cave',
  HIP_SAG: 'Hip sag', HIP_PIKE: 'Hip pike', INCOMPLETE_CONTRACTION: 'Incomplete contraction',
  ELBOW_DRIFT: 'Elbow drift', BODY_SWING: 'Body swing', TORSO_LEAN: 'Torso lean',
  INCOMPLETE_LOCKOUT: 'Incomplete lockout', LUMBAR_HYPEREXTENSION: 'Leaning back',
};

export function faultLabel(code) {
  return FAULTS[code] || String(code).toLowerCase().replace(/_/g, ' ');
}

export function fmt(v, digits = 0, unit = '') {
  if (v == null || Number.isNaN(Number(v))) return '–';
  return Number(v).toFixed(digits) + unit;
}
