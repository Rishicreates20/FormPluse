import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import { faultLabel, fmt, useApp } from './theme';

export function Card({ children, style }) {
  const { c } = useApp();
  return <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }, style]}>{children}</View>;
}

export function Title({ children, style }) {
  const { c } = useApp();
  return <Text accessibilityRole="header" style={[styles.title, { color: c.text }, style]}>{children}</Text>;
}

export function Label({ children, style }) {
  const { c } = useApp();
  return <Text style={[styles.label, { color: c.muted }, style]}>{children}</Text>;
}

export function Body({ children, style }) {
  const { c } = useApp();
  return <Text style={[styles.body, { color: c.text }, style]}>{children}</Text>;
}

export function Button({ title, onPress, kind = 'primary', disabled, style }) {
  const { c } = useApp();
  const primary = kind === 'primary';
  const danger = kind === 'danger';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: c.accent, borderColor: c.accent }
          : { backgroundColor: 'transparent', borderColor: danger ? c.fault : c.line },
        (disabled || pressed) && { opacity: disabled ? 0.45 : 0.85 },
        style,
      ]}>
      <Text style={[styles.buttonText, { color: primary ? c.onAccent : danger ? c.faultText : c.text }]}>{title}</Text>
    </Pressable>
  );
}

export function Loading() {
  const { c } = useApp();
  return <View style={styles.center}><ActivityIndicator color={c.accentText} /></View>;
}

export function ErrorNote({ message }) {
  const { c } = useApp();
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={[styles.error, { borderColor: c.fault }]}>
      <Text style={{ color: c.faultText, fontSize: 14 }}>{message}</Text>
    </View>
  );
}

export function Stat({ label, value, tone }) {
  const { c } = useApp();
  const color = tone === 'good' ? c.accentText : tone === 'partial' ? c.partialText : tone === 'fault' ? c.faultText : c.text;
  return (
    <View style={[styles.stat, { backgroundColor: c.surface, borderColor: c.line }]}>
      <Text style={[styles.label, { color: c.muted }]}>{label}</Text>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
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

// Shared summary view: rep-counting sets and range-of-motion results.
export function SummaryView({ summary }) {
  const { c } = useApp();
  if (!summary) return null;

  if (summary.joints) {
    return (
      <Card>
        <Title style={styles.h2}>Joint ranges</Title>
        <Label>{fmt(summary.frames_tracked)} frames tracked · track spans 0° to 180°</Label>
        {Object.entries(summary.joints).map(([name, j]) => (
          <View key={name} style={{ gap: 6 }}>
            <View style={styles.between}>
              <Body style={{ textTransform: 'capitalize' }}>{name}</Body>
              <Body style={{ fontWeight: '600' }}>{fmt(j.min_deg, 0, '°')} – {fmt(j.max_deg, 0, '°')}</Body>
            </View>
            <View style={[styles.track, { backgroundColor: c.track }]}>
              <View style={[styles.fill, { backgroundColor: c.good, left: `${(j.min_deg / 180) * 100}%`, width: `${Math.max(1, (j.range_deg / 180) * 100)}%` }]} />
            </View>
          </View>
        ))}
      </Card>
    );
  }

  const reps = summary.reps || [];
  const maxRom = Math.max(1, ...reps.map((r) => r.rom_deg || 0));
  const faults = Object.entries(summary.fault_breakdown || {}).sort((a, b) => b[1] - a[1]);
  const repsFor = {};
  (summary.form_events || []).forEach((e) => {
    const list = (repsFor[e.fault_code] = repsFor[e.fault_code] || []);
    if (!list.includes(e.rep_number)) list.push(e.rep_number);
  });

  return (
    <View style={{ gap: 12 }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <View
          accessibilityLabel={`Form score ${fmt(summary.form_score)} out of 100`}
          style={[styles.ring, { borderColor: (summary.form_score ?? 0) >= 80 ? c.good : c.partial }]}>
          <Text style={[styles.ringValue, { color: c.text }]}>{fmt(summary.form_score)}</Text>
          <Text style={[styles.label, { color: c.muted }]}>form score</Text>
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <Row label="Valid reps" value={fmt(summary.valid_reps)} color={c.accentText} />
          <Row label="Partial reps" value={fmt(summary.partial_reps)} color={c.partialText} />
          <Row label="Faults flagged" value={String((summary.form_events || []).length)} color={c.faultText} />
        </View>
      </Card>
      <View style={styles.row3}>
        <Stat label="Avg ROM" value={fmt(summary.avg_rom_deg, 0, '°')} />
        <Stat label="Tempo" value={fmt(summary.avg_tempo_sec, 1, ' s')} />
        <Stat label="Under tension" value={fmt(summary.time_under_tension_sec, 0, ' s')} />
      </View>
      {reps.length > 0 && (
        <Card>
          <Title style={styles.h2}>Rep by rep</Title>
          <View style={styles.bars} accessibilityLabel={`Range of motion for ${reps.length} reps`}>
            {reps.map((r) => (
              <View
                key={r.number}
                style={{ flex: 1, borderRadius: 4, height: `${Math.max(8, (r.rom_deg / maxRom) * 100)}%`, backgroundColor: r.valid ? c.good : c.partial }}
              />
            ))}
          </View>
          <Label>Bar height = range of motion · amber = partial rep</Label>
        </Card>
      )}
      <Card>
        <Title style={styles.h2}>What to work on</Title>
        {faults.length === 0 ? (
          <Body style={{ color: c.muted }}>No form faults flagged. Clean set.</Body>
        ) : (
          faults.map(([code, n]) => (
            <View key={code} style={[styles.fault, { backgroundColor: c.surface2 }]}>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: '600' }}>{faultLabel(code)}</Body>
                {repsFor[code] && <Label>Reps {repsFor[code].join(', ')}</Label>}
              </View>
              <Text style={{ color: c.faultText, fontWeight: '700' }}>×{n}</Text>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

function Row({ label, value, color }) {
  const { c } = useApp();
  return (
    <View style={styles.between}>
      <Text style={{ color: c.muted, fontSize: 14 }}>{label}</Text>
      <Text style={{ color, fontSize: 15, fontWeight: '600' }}>{value}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  h2: { fontSize: 16, fontWeight: '600', letterSpacing: 0 },
  label: { fontSize: 12 },
  body: { fontSize: 15 },
  button: { minHeight: 52, borderRadius: 26, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  center: { padding: 40, alignItems: 'center' },
  error: { borderWidth: 1, borderRadius: 14, padding: 12 },
  stat: { flex: 1, borderWidth: 1, borderRadius: 16, padding: 12, gap: 4 },
  statValue: { fontSize: 22, fontWeight: '700' },
  video: { width: '100%', height: 420, borderRadius: 20, backgroundColor: '#000' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: 4 },
  ring: { width: 104, height: 104, borderRadius: 52, borderWidth: 9, alignItems: 'center', justifyContent: 'center' },
  ringValue: { fontSize: 28, fontWeight: '700' },
  row3: { flexDirection: 'row', gap: 10 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 72 },
  fault: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12 },
});
