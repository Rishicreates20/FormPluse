import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { Body, Button, Card, ErrorNote, Label, Loading, Player, Stat, SummaryView, Title, styles } from './components';
import { EXERCISES, fmt, useApp } from './theme';

function Screen({ children, onRefresh, refreshing = false }) {
  const { c } = useApp();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accentText} /> : undefined}>
      {children}
    </ScrollView>
  );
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
      <Title>FormPulse</Title>
      <ErrorNote message={error} />
      <Card>
        <Title style={styles.h2}>Your training</Title>
        <View style={styles.row3}>
          <Stat label="Sets" value={s ? String(s.sets) : '–'} />
          <Stat label="Valid reps" value={s ? String(s.valid_reps) : '–'} />
          <Stat label="Avg form" value={s ? fmt(s.avg_form_score) : '–'} tone="good" />
        </View>
      </Card>

      <Title style={{ fontSize: 22 }}>Pick an exercise</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} accessibilityRole="radiogroup">
        {EXERCISES.map((e) => {
          const on = e.key === exercise;
          return (
            <Pressable
              key={e.key}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => setExercise(e.key)}
              style={{ width: '48%', minHeight: 84, padding: 14, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? c.accentText : c.line, backgroundColor: on ? c.sel : c.surface, justifyContent: 'flex-end', gap: 2 }}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{e.label}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{e.joint}</Text>
            </Pressable>
          );
        })}
      </View>

      <Button title="Analyze a video" onPress={() => go('analyze', { exercise })} />
      <Label style={{ textAlign: 'center' }}>
        Live camera coaching runs on a computer for now: python main.py -e {exercise} --voice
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
      setError('FormPulse needs access to your videos to analyze one.');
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
  const live = job?.live ? (job.live.reps != null ? `${job.live.reps} reps so far · ${job.live.partials} partial` : `${job.live.frames} frames tracked`) : null;

  return (
    <Screen>
      <Title>Analyze a video</Title>
      <ErrorNote message={error} />
      <Pressable
        accessibilityRole="button"
        onPress={pick}
        disabled={!!busy}
        style={{ minHeight: 180, borderRadius: 22, borderWidth: 2, borderStyle: 'dashed', borderColor: c.line, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 6 }}>
        <Text style={{ color: c.text, fontSize: 20, fontWeight: '600', textAlign: 'center' }}>
          {asset ? asset.fileName || 'Video selected' : 'Choose a workout video'}
        </Text>
        <Text style={{ color: c.muted, fontSize: 14 }}>
          {asset ? `${fmt((asset.duration || 0) / 1000, 1, ' s')} · tap to change` : 'From your camera roll'}
        </Text>
      </Pressable>

      <Card>
        <Title style={styles.h2}>Exercise</Title>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {EXERCISES.map((e) => {
            const on = e.key === exercise;
            return (
              <Pressable key={e.key} onPress={() => setExercise(e.key)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: on ? c.accent : c.surface2 }}>
                <Text style={{ color: on ? c.onAccent : c.text, fontWeight: on ? '600' : '400' }}>{e.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Label>Film side-on with your whole body in frame. Use a front view for knee cave.</Label>
      </Card>

      {busy ? (
        <Card>
          <View style={styles.between}>
            <Title style={styles.h2}>{job.status === 'uploading' ? 'Uploading…' : job.status === 'queued' ? 'Queued…' : 'Analyzing…'}</Title>
            <Text style={{ color: c.accentText, fontWeight: '700' }}>{pct}%</Text>
          </View>
          <View style={[styles.track, { backgroundColor: c.track, height: 10 }]}>
            <View style={[styles.fill, { backgroundColor: c.good, left: 0, width: `${pct}%` }]} />
          </View>
          {live && <Label>{live}</Label>}
        </Card>
      ) : (
        <Button title={asset ? 'Analyze video' : 'Choose a video first'} disabled={!asset} onPress={start} />
      )}
    </Screen>
  );
}

// ---- Result ------------------------------------------------------------------------
export function ResultScreen({ go, params }) {
  const { api } = useApp();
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
          <View style={{ gap: 2 }}>
            <Title style={{ fontSize: 24 }}>{a.exercise_label} set</Title>
            <Label>{a.filename}</Label>
          </View>
          <Player uri={api.url(a.video_url)} />
          <SummaryView summary={a.summary} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="danger" title="Delete" onPress={remove} style={{ flex: 1 }} />
            <Button title="Next set" onPress={() => go('analyze', { exercise: a.exercise })} style={{ flex: 1 }} />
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
        <Card><Body style={{ color: c.muted }}>No sets yet. Analyze a video from the Train tab.</Body></Card>
      )}
      {(data || []).map((a) => {
        const s = a.summary || {};
        const score = s.form_score;
        return (
          <Pressable key={a.id} accessibilityRole="button" onPress={() => a.status === 'done' && go('result', { id: a.id })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 64, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface }}>
            <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sel }}>
              <Text style={{ color: score >= 80 ? c.accentText : c.partialText, fontWeight: '700' }}>{score != null ? fmt(score) : '–'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: '600' }}>{a.exercise_label}</Body>
              <Label>
                {a.status !== 'done' ? a.status : s.valid_reps != null ? `${s.valid_reps} valid · ${s.partial_reps} partial` : `${s.frames_tracked} frames tracked`}
              </Label>
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

// ---- Real results (repo samples) -------------------------------------------------------
export function SamplesScreen() {
  const { c, api } = useApp();
  const [i, setI] = useState(0);
  const [{ data, error, loading }] = useLoad(() => api.samples(), [api]);
  const s = data?.[i];
  return (
    <Screen>
      <Title>Real results</Title>
      <ErrorNote message={error} />
      {loading && !data && <Loading />}
      {data && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="tablist">
          {data.map((x, j) => (
            <Pressable key={x.key} accessibilityRole="tab" accessibilityState={{ selected: j === i }} onPress={() => setI(j)}
              style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: j === i ? c.accent : c.surface2 }}>
              <Text style={{ color: j === i ? c.onAccent : c.text, fontWeight: '600' }}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {s && (
        <>
          <Player key={s.key} uri={api.url(s.video_url)} autoplay />
          <View><Body style={{ fontWeight: '600' }}>{s.title}</Body><Label>{s.meta}</Label></View>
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
    api.health().then((h) => live && setStatus(`Connected · model ${h.model}`)).catch((e) => live && setStatus(e.message));
    return () => { live = false; };
  }, [api]);

  return (
    <Screen>
      <Title>Settings</Title>
      <Card>
        <Title style={styles.h2}>Appearance</Title>
        <View style={{ flexDirection: 'row', gap: 10 }} accessibilityRole="radiogroup">
          {[['dark', 'Dark'], ['light', 'Light'], ['system', 'System']].map(([k, label]) => {
            const on = theme === k;
            return (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setTheme(k)}
                style={{ flex: 1, minHeight: 64, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? c.accentText : c.line, backgroundColor: on ? c.sel : c.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: c.text, fontWeight: on ? '700' : '500' }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Label>Camera screens stay dark in every theme so cues are readable over video.</Label>
      </Card>
      <Card>
        <Title style={styles.h2}>Server</Title>
        <Label>Address of the computer running "uvicorn server.app:app --host 0.0.0.0"</Label>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Server address"
          placeholder="http://192.168.1.20:8000"
          placeholderTextColor={c.muted}
          style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.line, paddingHorizontal: 12, color: c.text, backgroundColor: c.bg }}
        />
        <Button kind="secondary" title="Save and test" onPress={test} />
        {status && <Label>{status}</Label>}
      </Card>
    </Screen>
  );
}
