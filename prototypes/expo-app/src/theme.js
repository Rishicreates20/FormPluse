import { createContext, useContext } from 'react';

// FormPulse design system tokens (design-system/tokens.json). Obsidian is the default;
// camera and review surfaces stay dark in every theme.
export const palettes = {
  dark: {
    mode: 'dark',
    bgCanvas: '#090A0B', bgSurface: '#111316', bgSurfaceSelected: '#16191D', bgSunken: 'rgba(255,255,255,0.05)', bgBar: '#090A0B',
    borderHairline: 'rgba(255,255,255,0.10)', borderStrong: 'rgba(255,255,255,0.15)', borderActive: '#F4F4F2',
    textPrimary: '#F4F4F2', textSecondary: '#A1A1AA', textMuted: '#71717A',
    ctaBg: '#F4F4F2', ctaText: '#090A0B',
    valid: '#10B981', validSoft: 'rgba(16,185,129,0.15)', validBorder: 'rgba(16,185,129,0.35)', validInk: '#34D399',
    warn: '#F59E0B', warnSoft: 'rgba(245,158,11,0.15)', warnBorder: 'rgba(245,158,11,0.35)', warnInk: '#FBBF24',
    fault: '#EF4444', faultSoft: 'rgba(239,68,68,0.15)', faultBorder: 'rgba(239,68,68,0.35)', faultInk: '#F87171',
    bannerBg: 'rgba(69,10,10,0.90)', bannerBorder: 'rgba(239,68,68,0.40)', bannerCue: '#FEE2E2', bannerDetail: '#FCA5A5',
    track: 'rgba(255,255,255,0.10)',
  },
  light: {
    mode: 'light',
    bgCanvas: '#F4F4F2', bgSurface: '#FFFFFF', bgSurfaceSelected: '#F8FAFC', bgSunken: '#F1F5F9', bgBar: '#F4F4F2',
    borderHairline: '#E2E8F0', borderStrong: '#CBD5E1', borderActive: '#0F172A',
    textPrimary: '#0F172A', textSecondary: '#475569', textMuted: '#94A3B8',
    ctaBg: '#0F172A', ctaText: '#FFFFFF',
    valid: '#10B981', validSoft: 'rgba(16,185,129,0.15)', validBorder: 'rgba(16,185,129,0.35)', validInk: '#047857',
    warn: '#F59E0B', warnSoft: 'rgba(245,158,11,0.15)', warnBorder: 'rgba(245,158,11,0.35)', warnInk: '#B45309',
    fault: '#EF4444', faultSoft: 'rgba(239,68,68,0.15)', faultBorder: 'rgba(239,68,68,0.35)', faultInk: '#B91C1C',
    bannerBg: '#FEF2F2', bannerBorder: '#FCA5A5', bannerCue: '#7F1D1D', bannerDetail: '#B91C1C',
    track: '#E2E8F0',
  },
};

// Font families as registered in App.js. Numbers: JetBrains Mono (tabular). Labels and prose:
// Aeromove. Hero lines: Rexa Bold. Wordmark: Gopron Italic. The brand faces are single-weight.
export const fonts = {
  sans: 'Aeromove',
  display: 'RexaBold',
  accent: 'GopronItalic',
  mono: 'JetBrainsMono_400Regular',
  monoSemi: 'JetBrainsMono_600SemiBold',
  monoBold: 'JetBrainsMono_700Bold',
};

// Type scale from the design system (px == dp).
export const type = {
  repHero: { fontFamily: fonts.monoBold, fontSize: 48, lineHeight: 48, letterSpacing: -1.4, fontVariant: ['tabular-nums'] },
  score: { fontFamily: fonts.monoBold, fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums'] },
  metric: { fontFamily: fonts.monoBold, fontSize: 20, lineHeight: 28, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  liveAngle: { fontFamily: fonts.monoSemi, fontSize: 13, lineHeight: 16, fontVariant: ['tabular-nums'] },
  tick: { fontFamily: fonts.mono, fontSize: 9, lineHeight: 12, fontVariant: ['tabular-nums'] },
  display: { fontFamily: fonts.display, fontSize: 34, lineHeight: 36 },
  title: { fontFamily: fonts.sans, fontSize: 20, lineHeight: 25 },
  headline: { fontFamily: fonts.sans, fontSize: 24, lineHeight: 29 },
  sectionHeader: { fontFamily: fonts.sans, fontSize: 11, lineHeight: 15, letterSpacing: 1.1, textTransform: 'uppercase' },
  body: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 16, letterSpacing: 0.6 },
  data: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 16 },
  cta: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: 'uppercase' },
  micro: { fontFamily: fonts.sans, fontSize: 11, lineHeight: 16 },
  microPill: { fontFamily: fonts.sans, fontSize: 10, lineHeight: 12, letterSpacing: 0.8, textTransform: 'uppercase' },
  selectorName: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 20, letterSpacing: 0.35, textTransform: 'uppercase' },
  wordmark: { fontFamily: fonts.accent, fontSize: 18, lineHeight: 20, letterSpacing: 0.7, textTransform: 'uppercase' },
};

export const radius = { xs: 2, sm: 4, md: 6, lg: 8, full: 9999 };

export const AppContext = createContext(null);

export function useApp() {
  return useContext(AppContext);
}

// target: the valid zone from fitspot/exercises.py; view: recommended camera angle.
export const EXERCISES = [
  { key: 'squat', label: 'Squat', joint: 'Knee · hip–knee–ankle', target: '≤ 95°', view: 'SIDE' },
  { key: 'pushup', label: 'Push-up', joint: 'Elbow · shoulder–elbow–wrist', target: '≤ 90°', view: 'SIDE' },
  { key: 'curl', label: 'Bicep curl', joint: 'Elbow · shoulder–elbow–wrist', target: '< 45°', view: 'SIDE' },
  { key: 'lunge', label: 'Lunge', joint: 'Front knee', target: '≤ 115°', view: 'SIDE' },
  { key: 'press', label: 'Shoulder press', joint: 'Elbow lockout', target: '> 150°', view: 'SIDE' },
  { key: 'rom', label: 'Range of motion', joint: 'Stretch, no reps', target: 'ROM', view: 'SIDE' },
];

// Review titles and coaching cues (design-system FormDiagnostics labels).
const FAULTS = {
  TORSO_LEAN: { title: 'Torso lean > 45°', cue: 'Brace core and keep chest proud out of the hole' },
  FORWARD_LEAN: { title: 'Forward lean', cue: 'Keep your chest up' },
  SHALLOW_DEPTH: { title: 'Depth > 95° target', cue: 'Sink hips below parallel before driving up', tone: 'warn' },
  KNEE_VALGUS: { title: 'Knee cave (valgus)', cue: 'Drive knees outward over second toe' },
  HIP_SAG: { title: 'Hip sag', cue: 'Brace your core so shoulder, hip and ankle stay in line' },
  HIP_PIKE: { title: 'Hip pike', cue: 'Lower your hips into one line' },
  INCOMPLETE_CONTRACTION: { title: 'Contraction > 45°', cue: 'Curl all the way up', tone: 'warn' },
  ELBOW_DRIFT: { title: 'Elbow drift', cue: 'Keep your elbows tucked' },
  BODY_SWING: { title: 'Torso swing', cue: 'Keep the torso still through the curl' },
  INCOMPLETE_LOCKOUT: { title: 'Incomplete lockout', cue: 'Lock out fully overhead', tone: 'warn' },
  LUMBAR_HYPEREXTENSION: { title: 'Lower-back arch', cue: "Keep ribs down; don't lean back to press" },
};

export function faultInfo(code) {
  return FAULTS[code] || { title: String(code).toLowerCase().replace(/_/g, ' '), cue: '' };
}

export function faultLabel(code) {
  return faultInfo(code).title;
}

export function fmt(v, digits = 0, unit = '') {
  if (v == null || Number.isNaN(Number(v))) return '–';
  return Number(v).toFixed(digits) + unit;
}

export function pad2(v) {
  if (v == null || Number.isNaN(Number(v))) return '–';
  return String(Math.max(0, Math.round(Number(v)))).padStart(2, '0');
}
