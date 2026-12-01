import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_API_URL, makeApi } from './src/api';
import { AnalyzeScreen, HistoryScreen, HomeScreen, ResultScreen, SamplesScreen, SettingsScreen } from './src/screens';
import { AppContext, palettes } from './src/theme';

const TABS = [
  { key: 'home', label: 'Train' },
  { key: 'history', label: 'History' },
  { key: 'samples', label: 'Results' },
  { key: 'settings', label: 'Settings' },
];
const SCREENS = { home: HomeScreen, history: HistoryScreen, samples: SamplesScreen, settings: SettingsScreen, analyze: AnalyzeScreen, result: ResultScreen };

export default function App() {
  const system = useColorScheme();
  const [theme, setThemeState] = useState('dark');
  const [apiUrl, setApiUrlState] = useState(DEFAULT_API_URL);
  // A tiny stack: tabs at the bottom, detail screens (analyze, result) pushed on top.
  const [stack, setStack] = useState([{ name: 'home' }]);

  useEffect(() => {
    AsyncStorage.multiGet(['fp-theme', 'fp-api-url']).then((pairs) => {
      const saved = Object.fromEntries(pairs);
      if (saved['fp-theme']) setThemeState(saved['fp-theme']);
      if (saved['fp-api-url']) setApiUrlState(saved['fp-api-url']);
    });
  }, []);

  const current = stack[stack.length - 1];
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        setStack((s) => s.slice(0, -1));
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length]);

  const value = useMemo(() => {
    const resolved = theme === 'system' ? (system === 'light' ? 'light' : 'dark') : theme;
    return {
      c: palettes[resolved],
      theme,
      setTheme: (t) => { setThemeState(t); AsyncStorage.setItem('fp-theme', t); },
      apiUrl,
      setApiUrl: (u) => { const v = u.trim(); setApiUrlState(v); AsyncStorage.setItem('fp-api-url', v); },
      api: makeApi(apiUrl),
    };
  }, [theme, system, apiUrl]);
  const c = value.c;

  function go(name, params) {
    if (TABS.some((t) => t.key === name)) setStack([{ name }]);
    else setStack((s) => [...s, { name, params }]);
  }
  const Screen = SCREENS[current.name];
  const tab = stack[0].name;

  return (
    <SafeAreaProvider>
      <AppContext.Provider value={value}>
        <StatusBar style={c.mode === 'dark' ? 'light' : 'dark'} />
        <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'left', 'right']}>
          {stack.length > 1 && (
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setStack((s) => s.slice(0, -1))}
              style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: 'center' }}>
              <Text style={{ color: c.accentText, fontSize: 16, fontWeight: '600' }}>‹ Back</Text>
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Screen key={JSON.stringify(current)} go={go} params={current.params} />
          </View>
        </SafeAreaView>
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: c.nav, borderTopWidth: 1, borderTopColor: c.line }}>
          <View style={{ flexDirection: 'row' }} accessibilityRole="tablist">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => go(t.key)}
                  style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: on ? c.accentText : c.muted, fontSize: 13, fontWeight: on ? '700' : '500' }}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      </AppContext.Provider>
    </SafeAreaProvider>
  );
}
