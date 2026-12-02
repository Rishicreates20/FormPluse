import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

import { faultInfo, fmt, pad2, radius, type, useApp } from './theme';

// ---- Icons: lucide paths (24 viewBox), 16dp, 1.75 stroke ------------------------------
const ICONS = {
  Upload: [['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }], ['polyline', { points: '17 8 12 3 7 8' }], ['line', { x1: 12, x2: 12, y1: 3, y2: 15 }]],
  Check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  AlertTriangle: [['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }], ['path', { d: 'M12 9v4' }], ['path', { d: 'M12 17h.01' }]],
  RotateCcw: [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5' }]],
  SlidersHorizontal: [['line', { x1: 21, x2: 14, y1: 4, y2: 4 }], ['line', { x1: 10, x2: 3, y1: 4, y2: 4 }], ['line', { x1: 21, x2: 12, y1: 12, y2: 12 }], ['line', { x1: 8, x2: 3, y1: 12, y2: 12 }], ['line', { x1: 21, x2: 16, y1: 20, y2: 20 }], ['line', { x1: 12, x2: 3, y1: 20, y2: 20 }], ['line', { x1: 14, x2: 14, y1: 2, y2: 6 }], ['line', { x1: 8, x2: 8, y1: 10, y2: 14 }], ['line', { x1: 16, x2: 16, y1: 18, y2: 22 }]],
  Camera: [['path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z' }], ['circle', { cx: 12, cy: 13, r: 3 }]],
  X: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
};
const SVG_TAGS = { path: Path, circle: Circle, line: Line, polyline: Polyline };

export function Icon({ name, color, size = 16 }) {
  const { c } = useApp();
  const stroke = color || c.textSecondary;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      {(ICONS[name] || []).map(([tag, props], i) => {
        const Tag = SVG_TAGS[tag];
        return <Tag key={i} {...props} />;
      })}
    </Svg>
  );
}

// The spec's logo mark; its colors are fixed in every theme.
export function BrandMark({ size = 24 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityLabel="FormPulse">
      <Rect width={24} height={24} rx={6} fill="#111316" stroke="rgba(255,255,255,0.14)" />
      <Path d="M7 6V16H17" stroke="#F4F4F2" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={7} cy={16} r={2.5} fill="#10B981" />
    </Svg>
  );
}

export function Wordmark() {
  const { c } = useApp();
  return (
    <View style={styles.brand}>
      <BrandMark />
      <Text style={[type.wordmark, { color: c.textPrimary }]}>FormPulse</Text>
    </View>
  );
}

export function StatusPill({ label = 'ON-DEVICE', value, dot = 'valid' }) {
  const { c } = useApp();
  const dotColor = dot === 'warn' ? c.warn : dot === 'fault' ? c.faultInk : dot === 'neutral' ? c.textMuted : c.valid;
  return (
    <View style={[styles.pill, { backgroundColor: c.bgSunken, borderColor: c.borderHairline }]}>
      <View style={[styles.dot, { backgroundColor: dotColor }]} />
      <Text style={[type.microPill, { color: c.textSecondary }]}>{label}</Text>
      {value != null && <Text style={[type.microPill, { color: c.textPrimary }]}>· {value}</Text>}
    </View>
  );
}

// ---- Surfaces and text ----------------------------------------------------------------
export function Card({ children, style }) {
  const { c } = useApp();
  return <View style={[styles.card, { backgroundColor: c.bgSurface, borderColor: c.borderHairline }, style]}>{children}</View>;
}

export function Title({ children, style }) {
  const { c } = useApp();
  return <Text accessibilityRole="header" style={[type.headline, { color: c.textPrimary }, style]}>{children}</Text>;
}

export function SectionHeader({ children, style }) {
  const { c } = useApp();
  return <Text accessibilityRole="header" style={[type.sectionHeader, { color: c.textSecondary }, style]}>{children}</Text>;
}

export function Label({ children, style }) {
  const { c } = useApp();
  return <Text style={[type.data, { color: c.textSecondary }, style]}>{children}</Text>;
}

export function Body({ children, style }) {
  const { c } = useApp();
  return <Text style={[type.body, { color: c.textPrimary }, style]}>{children}</Text>;
}

// ActionButton: primary (cta fill), secondary (surface + strong border), ghost, danger.
export function Button({ title, onPress, kind = 'primary', disabled, style, icon }) {
  const { c } = useApp();
  const look = {
    primary: { bg: c.ctaBg, border: c.ctaBg, text: c.ctaText },
    secondary: { bg: c.bgSurface, border: c.borderStrong, text: c.textPrimary },
    ghost: { bg: 'transparent', border: c.borderHairline, text: c.textSecondary },
    danger: { bg: 'transparent', border: c.faultBorder, text: c.faultInk },
  }[kind] || {};
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: look.bg, borderColor: look.border },
        disabled && { opacity: 0.4 },
        pressed && !disabled && { transform: [{ scale: 0.99 }] },
        style,
      ]}>
      {icon && <Icon name={icon} color={look.text} />}
      <Text style={[type.cta, { color: look.text }]}>{title}</Text>
    </Pressable>
  );
}

export function Loading() {
  const { c } = useApp();
  return <View style={styles.center}><ActivityIndicator color={c.textPrimary} /></View>;
}

// FaultBanner styling for errors: AlertTriangle, the message, coral ground.
export function ErrorNote({ message }) {
  const { c } = useApp();
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: c.bannerBg, borderColor: c.bannerBorder }]}>
      <Icon name="AlertTriangle" color={c.bannerCue} />
      <Text style={[type.data, { color: c.bannerCue, flex: 1 }]}>{message}</Text>
    </View>
  );
}

// MetricTile: uppercase label over a tabular JetBrains Mono value.
export function Stat({ label, value, tone, sublabel, hero }) {
  const { c } = useApp();
  const color = tone === 'good' ? c.validInk : tone === 'partial' ? c.warnInk : tone === 'fault' ? c.faultInk : tone === 'muted' ? c.textSecondary : c.textPrimary;
  return (
    <View style={[styles.stat, { backgroundColor: c.bgSurface, borderColor: c.borderHairline }]}>
      <Text style={[type.sectionHeader, { color: c.textSecondary }]} numberOfLines={1}>{label}</Text>
      <Text style={[hero ? type.repHero : type.metric, { color }]}>{value}</Text>
      {sublabel != null && <Text style={[type.micro, { color: c.textSecondary }]}>{sublabel}</Text>}
    </View>
  );
}

// ExerciseSelectorCard: name + joint, target badge and camera view.
export function ExerciseCard({ exercise, selected, onPress, compact }) {
  const { c } = useApp();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.select, compact && { paddingVertical: 10 }, {
        borderColor: selected ? c.borderActive : c.borderHairline,
        backgroundColor: selected ? c.bgSurfaceSelected : c.bgSurface,
      }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.selectorName, { color: c.textPrimary }]}>{exercise.label}</Text>
        {!compact && <Text style={[type.data, { color: c.textSecondary, marginTop: 2 }]}>{exercise.joint}</Text>}
      </View>
      <View style={styles.badges}>
        <Text style={[type.micro, styles.badge, { color: c.textPrimary, backgroundColor: c.bgSunken, borderColor: c.borderHairline }]}>{exercise.target}</Text>
        <Text style={[type.micro, styles.badge, { color: c.textSecondary, borderColor: c.borderHairline }]}>{exercise.view}</Text>
      </View>
    </Pressable>
  );
}

// 6dp track; fill is text-primary until done, then state-valid.
export function ProgressBar({ pct, done }) {
  const { c } = useApp();
  return (
    <View style={[styles.track, { backgroundColor: c.track }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <View style={[styles.fill, { left: 0, width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: done ? c.valid : c.textPrimary }]} />
    </View>
  );
}

export function Player({ uri, autoplay = false }) {
  const player = useVideoPlayer(uri ? { uri } : null, (p) => {
    p.loop = true;
    p.muted = true;
    if (autoplay) p.play();
  });
  if (!uri) return null;
  return (
    <VideoView
      style={styles.video}
      player={player}
      nativeControls
      contentFit="contain"
      accessibilityLabel="Workout video with pose overlay"
    />
  );
}

// Set Review: form score, metrics, rep-by-rep strip and form diagnostics. Always dark.
export function SummaryView({ summary }) {
  const { c } = useApp();
  if (!summary) return null;

  if (summary.joints) {
    return (
      <Card>
        <SectionHeader>Joint ranges</SectionHeader>
        <Label>{fmt(summary.frames_tracked)} frames tracked · track spans 0° to 180°</Label>
        {Object.entries(summary.joints).map(([name, j]) => (
          <View key={name} style={{ gap: 6 }}>
            <View style={styles.between}>
              <Text style={[type.label, { color: c.textPrimary, textTransform: 'uppercase' }]}>{name}</Text>
              <Text style={[type.liveAngle, { color: c.textPrimary }]}>{fmt(j.min_deg, 0, '°')} – {fmt(j.max_deg, 0, '°')}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: c.track }]}>
              <View style={[styles.fill, { backgroundColor: c.valid, left: `${(j.min_deg / 180) * 100}%`, width: `${Math.max(1, (j.range_deg / 180) * 100)}%` }]} />
            </View>
          </View>
        ))}
      </Card>
    );
  }

  const reps = summary.reps || [];
  const maxRom = Math.max(1, ...reps.map((r) => r.rom_deg || 0));
  const faultReps = {};
  (summary.form_events || []).forEach((e) => {
    const list = (faultReps[e.fault_code] = faultReps[e.fault_code] || []);
    if (!list.includes(e.rep_number)) list.push(e.rep_number);
  });
  const faults = Object.keys(summary.fault_breakdown || {}).sort((a, b) => summary.fault_breakdown[b] - summary.fault_breakdown[a]);
  const faulted = new Set((summary.form_events || []).map((e) => e.rep_number));

  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.between, styles.reviewHead, { borderBottomColor: c.borderHairline }]}>
        <SectionHeader>Set complete</SectionHeader>
        <View style={{ alignItems: 'flex-end' }} accessibilityLabel={`Form score ${fmt(summary.form_score)} out of 100`}>
          <Text style={[type.score, { color: c.validInk }]}>{fmt(summary.form_score)}</Text>
          <SectionHeader>Form score</SectionHeader>
        </View>
      </View>
      <View style={styles.row2}>
        <Stat label="Valid" value={pad2(summary.valid_reps)} />
        <Stat label="Partial" value={pad2(summary.partial_reps)} tone={summary.partial_reps > 0 ? 'partial' : 'muted'} />
      </View>
      <View style={styles.row3}>
        <Stat label="Avg ROM" value={fmt(summary.avg_rom_deg, 0, '°')} />
        <Stat label="Tempo" value={fmt(summary.avg_tempo_sec, 1, 's')} />
        <Stat label="TUT" value={fmt(summary.time_under_tension_sec, 0, 's')} />
      </View>
      {reps.length > 0 && (
        <Card>
          <View style={styles.between}>
            <Text style={[type.micro, { color: c.textSecondary }]}>REP-BY-REP ROM</Text>
            <Text style={[type.micro, { color: c.textSecondary }]}>{reps.length} REPS</Text>
          </View>
          <View style={styles.bars} accessibilityLabel={`Range of motion for ${reps.length} reps`}>
            {reps.map((r) => {
              const color = !r.valid ? c.warn : faulted.has(r.number) ? c.fault : c.valid;
              return (
                <View key={r.number} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <Text style={[type.tick, { color: c.textSecondary }]}>{fmt(r.rom_deg, 0, '°')}</Text>
                  <View style={[styles.well, { backgroundColor: c.bgSunken }]}>
                    <View style={{ width: '100%', borderRadius: radius.xs, height: `${Math.max(12, (r.rom_deg / maxRom) * 100)}%`, backgroundColor: color }} />
                  </View>
                  <Text style={[type.tick, { color: c.textMuted }]}>{r.number}</Text>
                </View>
              );
            })}
          </View>
        </Card>
      )}
      <View style={{ gap: 8 }}>
        <SectionHeader>Form diagnostics</SectionHeader>
        {faults.length === 0 ? (
          <View style={[styles.clean, { backgroundColor: c.validSoft, borderColor: c.validBorder }]}>
            <Icon name="Check" color={c.validInk} />
            <Text style={[type.data, { color: c.validInk }]}>Clean set — zero biomechanical faults flagged.</Text>
          </View>
        ) : (
          faults.map((code) => {
            const info = faultInfo(code);
            const warn = info.tone === 'warn';
            const list = faultReps[code];
            return (
              <Card key={code} style={styles.diag}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[type.label, { color: c.textPrimary }]}>{info.title}</Text>
                  {!!info.cue && <Text style={[type.body, { color: c.textSecondary }]}>{info.cue}</Text>}
                </View>
                <Text style={[type.micro, styles.badge, {
                  color: warn ? c.warnInk : c.faultInk,
                  backgroundColor: warn ? c.warnSoft : c.faultSoft,
                  borderColor: warn ? c.warnBorder : c.faultBorder,
                }]}>
                  {list ? `${list.length === 1 ? 'Rep' : 'Reps'} ${list.join(', ')}` : `×${summary.fault_breakdown[code]}`}
                </Text>
              </Card>
            );
          })
        )}
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingHorizontal: 10, borderRadius: radius.full, borderWidth: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 12 },
  button: { minHeight: 48, borderRadius: radius.lg, borderWidth: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  center: { padding: 40, alignItems: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 14 },
  stat: { flex: 1, borderWidth: 1, borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 14, gap: 4, minWidth: 0 },
  select: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: 16 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { borderWidth: 1, borderRadius: radius.sm, paddingVertical: 2, paddingHorizontal: 8, overflow: 'hidden' },
  video: { width: '100%', height: 420, borderRadius: radius.lg, backgroundColor: '#090A0B' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  track: { height: 6, borderRadius: radius.full, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: radius.full },
  row2: { flexDirection: 'row', gap: 8 },
  row3: { flexDirection: 'row', gap: 8 },
  reviewHead: { alignItems: 'flex-end', paddingBottom: 14, borderBottomWidth: 1 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 96 },
  well: { width: '100%', height: 64, justifyContent: 'flex-end', borderRadius: radius.xs },
  diag: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  clean: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: radius.lg, padding: 14 },
});
