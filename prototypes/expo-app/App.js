import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular';
import { JetBrainsMono_600SemiBold } from '@expo-google-fonts/jetbrains-mono/600SemiBold';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono/700Bold';

import { DEFAULT_API_URL, makeApi } from './src/api';
import { AnalyzeScreen, HistoryScreen, HomeScreen, ResultScreen, SamplesScreen, SettingsScreen } from './src/screens';
import { AppContext, palettes, type } from './src/theme';

const TABS = [
  { key: 'home', label: 'Train' },
  { key: 'history', label: 'History' },
  { key: 'samples', label: 'Results' },
  { key: 'settings', label: 'Settings' },
];
const SCREENS = { home: HomeScreen, history: HistoryScreen, samples: SamplesScreen, settings: SettingsScreen, analyze: AnalyzeScreen, result: ResultScreen };

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Aeromove: require('./assets/fonts/AeromoveDemoRegular.ttf'),
    RexaBold: require('./assets/fonts/RexaBoldDemo-Regular.otf'),
    GopronItalic: require('./assets/fonts/GopronItalic.otf'),
    JetBrainsMono_400Regular,
    JetBrainsMono_600SemiBold,
    JetBrainsMono_700Bold,
  });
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

  // Fonts load from the bundle; if one fails, the system font is used instead.
  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, backgroundColor: palettes.dark.bgCanvas, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={palettes.dark.textPrimary} />
      </View>
    );
  }

  function go(name, params) {
    if (TABS.some((t) => t.key === name)) setStack([{ name }]);
    else setStack((s) => [...s, { name, params }]);
  }
  const Screen = SCREENS[current.name];
  const tab = stack[0].name;
  const darkScreen = current.name === 'result' || current.name === 'samples';
  const top = darkScreen ? palettes.dark : c;

  return (
    <SafeAreaProvider>
      <AppContext.Provider value={value}>
        <StatusBar style={top.mode === 'dark' ? 'light' : 'dark'} />
        <SafeAreaView style={{ flex: 1, backgroundColor: top.bgCanvas }} edges={['top', 'left', 'right']}>
          {stack.length > 1 && (
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setStack((s) => s.slice(0, -1))}
              style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: top.borderHairline }}>
              <Text style={[type.cta, { color: top.textPrimary }]}>‹ Back</Text>
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Screen key={JSON.stringify(current)} go={go} params={current.params} />
          </View>
        </SafeAreaView>
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: c.bgBar, borderTopWidth: 1, borderTopColor: c.borderHairline }}>
          <View style={{ flexDirection: 'row' }} accessibilityRole="tablist">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => go(t.key)}
                  style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderTopWidth: 2, borderTopColor: on ? c.textPrimary : 'transparent' }}>
                  <Text style={[type.microPill, { fontSize: 11, color: on ? c.textPrimary : c.textSecondary }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      </AppContext.Provider>
    </SafeAreaProvider>
  );
}
