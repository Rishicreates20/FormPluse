import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import {
  Body, Button, Card, ErrorNote, ExerciseCard, Icon, Label, Loading, Player, ProgressBar,
  SectionHeader, Stat, StatusPill, SummaryView, Title, Wordmark, styles,
} from './components';
import { AppContext, EXERCISES, fmt, palettes, radius, type, useApp } from './theme';

function Screen({ children, onRefresh, refreshing = false }) {
  const { c } = useApp();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bgCanvas }}
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.textPrimary} /> : undefined}>
      {children}
    </ScrollView>
  );
}

// Review screens stay obsidian in every theme.
function Dark({ children }) {
  const ctx = useApp();
  return <AppContext.Provider value={{ ...ctx, c: palettes.dark }}>{children}</AppContext.Provider>;
}

function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    fn()
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((e) => setState({ data: null, error: e.message, loading: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(load, [load]);
  return [state, load];
}

// ---- Home ---------------------------------------------------------------------------
export function HomeScreen({ go }) {
  const { c, api } = useApp();
  const [exercise, setExercise] = useState('squat');
  const [{ data: s, error, loading }, reload] = useLoad(() => api.stats(), [api]);

  return (
    <Screen onRefresh={reload} refreshing={loading && !!s}>
      <View style={styles.between}>
        <Wordmark />
        <StatusPill label="ON-DEVICE" value="60 FPS" />
      </View>

      <View style={{ gap: 10, paddingTop: 8 }}>
        <Text style={[type.display, { color: c.textPrimary }]}>Real-time joint tracking.</Text>
        <Text style={[type.display, { color: c.textSecondary }]}>Zero cloud video.</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>Count valid reps, catch form breakdown, and audit ROM set by set.</Text>
      </View>

      <ErrorNote message={error} />
      <View style={styles.row3}>
        <Stat label="Sets" value={s ? String(s.sets) : '–'} />
        <Stat label="Valid reps" value={s ? String(s.valid_reps) : '–'} />
        <Stat label="Avg form" value={s ? fmt(s.avg_form_score) : '–'} tone="good" />
      </View>

      <View style={{ gap: 8 }}>
        <View style={styles.between}>
          <SectionHeader>Pick a movement</SectionHeader>
          <SectionHeader>Target · View</SectionHeader>
        </View>
        <View style={{ gap: 8 }} accessibilityRole="radiogroup">
          {EXERCISES.map((e) => (
            <ExerciseCard key={e.key} exercise={e} selected={e.key === exercise} onPress={() => setExercise(e.key)} />
          ))}
        </View>
      </View>

      <Button title="Analyze a video" icon="Upload" onPress={() => go('analyze', { exercise })} />
      <Label style={{ textAlign: 'center' }}>
        Live camera coaching runs on a computer: python main.py -e {exercise} --voice
      </Label>
    </Screen>
  );
}

// ---- Analyze: pick a video, upload, watch progress -------------------------------------
export function AnalyzeScreen({ go, params }) {
  const { c, api } = useApp();
  const [exercise, setExercise] = useState(params?.exercise || 'squat');
  const [asset, setAsset] = useState(null);
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function pick() {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Allow access to your videos to analyze one.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
    if (!res.canceled && res.assets?.length) setAsset(res.assets[0]);
  }

  function poll(id) {
    api.analysis(id).then((a) => {
      setJob(a);
      if (a.status === 'done') go('result', { id });
      else if (a.status === 'failed') setError(`Analysis failed: ${a.error || 'unknown error'}`);
      else timer.current = setTimeout(() => poll(id), 1000);
    }).catch((e) => setError(e.message));
  }

  async function start() {
    setError(null);
    setJob({ status: 'uploading', progress: 0 });
    try {
      const a = await api.upload(asset, exercise);
      poll(a.id);
    } catch (e) {
      setJob(null);
      setError(e.message);
    }
  }

  const busy = job && job.status !== 'failed';
  const pct = Math.round((job?.progress || 0) * 100);
  const live = job?.live ? (job.live.reps != null ? `${job.live.reps} reps · ${job.live.partials} partial` : `${job.live.frames} frames tracked`) : null;

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <SectionHeader>Video check</SectionHeader>
        <Title>Audit a set you already filmed</Title>
      </View>
      <ErrorNote message={error} />
      <Pressable
        accessibilityRole="button"
        onPress={pick}
        disabled={!!busy}
        style={{ minHeight: 160, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: asset ? c.textPrimary : c.borderStrong, backgroundColor: c.bgSurface, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 10 }}>
        <Icon name="Upload" />
        <Text style={[type.label, { color: c.textPrimary, textAlign: 'center' }]}>
          {asset ? asset.fileName || 'Video selected' : 'Choose MP4 or WebM · Max 10 min · Single athlete'}
        </Text>
        <Text style={[type.micro, { color: asset ? c.validInk : c.textSecondary }]}>
          {asset ? `${fmt((asset.duration || 0) / 1000, 1, 's')} · tap to change` : 'From your camera roll'}
        </Text>
      </Pressable>

      <View style={{ gap: 8 }}>
        <SectionHeader>Exercise</SectionHeader>
        {EXERCISES.map((e) => (
          <ExerciseCard key={e.key} compact exercise={e} selected={e.key === exercise} onPress={() => setExercise(e.key)} />
        ))}
        <Label>Film side-on with your whole body in frame. Use a front view for knee cave.</Label>
      </View>

      {busy ? (
        <Card>
          <View style={styles.between}>
            <SectionHeader>{job.status === 'uploading' ? 'Uploading' : job.status === 'queued' ? 'Queued' : 'Analyzing'}</SectionHeader>
            <Text style={[type.liveAngle, { color: c.textPrimary }]}>{pct}%</Text>
          </View>
          <ProgressBar pct={pct} done={pct >= 100} />
          {live && <Text style={[type.micro, { color: c.textSecondary }]}>{live}</Text>}
        </Card>
      ) : (
        <Button title={asset ? 'Analyze video' : 'Choose a video first'} disabled={!asset} onPress={start} />
      )}
    </Screen>
  );
}

// ---- Result (Set Review, always dark) -------------------------------------------------
export function ResultScreen(props) {
  return <Dark><ResultInner {...props} /></Dark>;
}

function ResultInner({ go, params }) {
  const { c, api } = useApp();
  const [{ data: a, error, loading }] = useLoad(() => api.analysis(params.id), [api, params.id]);
  if (loading && !a) return <Screen><Loading /></Screen>;

  function remove() {
    Alert.alert('Delete analysis?', 'This removes the video and summary from the server.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => api.remove(params.id).then(() => go('history')) },
    ]);
  }

  return (
    <Screen>
      <ErrorNote message={error} />
      {a && (
        <>
          <View style={{ gap: 4 }}>
            <Text accessibilityRole="header" style={[type.title, { color: c.textPrimary, textTransform: 'uppercase' }]}>{a.exercise_label}</Text>
            <Text style={[type.micro, { color: c.textSecondary }]}>{a.filename}</Text>
          </View>
          <Player uri={api.url(a.video_url)} />
          <SummaryView summary={a.summary} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button kind="danger" title="Delete" onPress={remove} style={{ flex: 1 }} />
            <Button title="Next set →" onPress={() => go('analyze', { exercise: a.exercise })} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </Screen>
  );
}

// ---- History -------------------------------------------------------------------------
export function HistoryScreen({ go }) {
  const { c, api } = useApp();
  const [{ data, error, loading }, reload] = useLoad(() => api.analyses(), [api]);
  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Title>History</Title>
      <ErrorNote message={error} />
      {loading && !data && <Loading />}
      {data && data.length === 0 && (
        <Card><Body style={{ color: c.textSecondary }}>No sets yet. Analyze a video from the Train tab.</Body></Card>
      )}
      {(data || []).map((a) => {
        const s = a.summary || {};
        const score = s.form_score;
        return (
          <Pressable key={a.id} accessibilityRole="button" onPress={() => a.status === 'done' && go('result', { id: a.id })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 64, borderRadius: radius.lg, borderWidth: 1, borderColor: c.borderHairline, backgroundColor: c.bgSurface }}>
            <View style={{ width: 52, alignItems: 'flex-start' }}>
              <Text style={[type.metric, { color: score == null ? c.textMuted : score >= 80 ? c.validInk : c.warnInk }]}>{score != null ? fmt(score) : '–'}</Text>
              <Text style={[type.microPill, { color: c.textSecondary }]}>Form</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[type.selectorName, { color: c.textPrimary }]}>{a.exercise_label}</Text>
              <Text style={[type.micro, { color: c.textSecondary }]}>
                {a.status !== 'done' ? a.status.toUpperCase() : s.valid_reps != null ? `${s.valid_reps} valid · ${s.partial_reps} partial` : `${s.frames_tracked} frames tracked`}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

// ---- Real results (repo samples, always dark) ----------------------------------------
export function SamplesScreen() {
  return <Dark><SamplesInner /></Dark>;
}

function SamplesInner() {
  const { c, api } = useApp();
  const [i, setI] = useState(0);
  const [{ data, error, loading }] = useLoad(() => api.samples(), [api]);
  const s = data?.[i];
  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <SectionHeader>Field footage</SectionHeader>
        <Title>Real results</Title>
      </View>
      <ErrorNote message={error} />
      {loading && !data && <Loading />}
      {data && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="tablist">
          {data.map((x, j) => {
            const on = j === i;
            return (
              <Pressable key={x.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setI(j)}
                style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: radius.lg, borderWidth: 1, justifyContent: 'center', borderColor: on ? c.borderActive : c.borderHairline, backgroundColor: on ? c.bgSurfaceSelected : c.bgSurface }}>
                <Text style={[type.label, { color: on ? c.textPrimary : c.textSecondary, textTransform: 'uppercase' }]}>{x.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {s && (
        <>
          <Player key={s.key} uri={api.url(s.video_url)} autoplay />
          <View style={{ gap: 2 }}>
            <Text style={[type.label, { color: c.textPrimary, textTransform: 'uppercase' }]}>{s.title}</Text>
            <Text style={[type.micro, { color: c.textSecondary }]}>{s.meta}</Text>
          </View>
          <SummaryView summary={s.summary} />
        </>
      )}
    </Screen>
  );
}

// ---- Settings ------------------------------------------------------------------------
export function SettingsScreen() {
  const { c, theme, setTheme, apiUrl, setApiUrl, api } = useApp();
  const [draft, setDraft] = useState(apiUrl);
  const [status, setStatus] = useState(null);

  function test() {
    setStatus('Checking…');
    setApiUrl(draft);
  }
  useEffect(() => {
    let live = true;
    api.health().then((h) => live && setStatus({ ok: true, text: `Connected · model ${h.model}` })).catch((e) => live && setStatus({ ok: false, text: e.message }));
    return () => { live = false; };
  }, [api]);

  return (
    <Screen>
      <Title>Settings</Title>
      <Card>
        <SectionHeader>Appearance</SectionHeader>
        <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
          {[['dark', 'Obsidian'], ['light', 'Alabaster'], ['system', 'System']].map(([k, label]) => {
            const on = theme === k;
            return (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setTheme(k)}
                style={{ flex: 1, minHeight: 48, borderRadius: radius.lg, borderWidth: 1, borderColor: on ? c.borderActive : c.borderHairline, backgroundColor: on ? c.bgSurfaceSelected : c.bgSurface, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[type.cta, { color: on ? c.textPrimary : c.textSecondary }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Label>Camera and review screens stay obsidian in every theme so cues read over video.</Label>
      </Card>
      <Card>
        <SectionHeader>Server</SectionHeader>
        <Label>Address of the computer running "uvicorn server.app:app --host 0.0.0.0"</Label>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Server address"
          placeholder="http://192.168.1.20:8000"
          placeholderTextColor={c.textMuted}
          style={[type.liveAngle, { minHeight: 48, borderRadius: radius.lg, borderWidth: 1, borderColor: c.borderStrong, paddingHorizontal: 12, color: c.textPrimary, backgroundColor: c.bgCanvas }]}
        />
        <Button kind="secondary" title="Save and test" onPress={test} />
        {status && (typeof status === 'string'
          ? <Label>{status}</Label>
          : <StatusPill label={status.ok ? 'Connected' : 'Offline'} dot={status.ok ? 'valid' : 'fault'} value={status.ok ? status.text.replace('Connected · ', '') : undefined} />)}
        {status && typeof status !== 'string' && !status.ok && <Label style={{ color: c.faultInk }}>{status.text}</Label>}
      </Card>
    </Screen>
  );
}
