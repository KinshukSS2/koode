import { AnekMalayalam_400Regular, AnekMalayalam_500Medium, AnekMalayalam_700Bold, AnekMalayalam_800ExtraBold, useFonts } from '@expo-google-fonts/anek-malayalam';
import Feather from '@expo/vector-icons/Feather';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, DEMO, loadToken, Me, Places, SERVER, User, whenSignedOut } from './src/api';
import { keep, loadSaved, saved } from './src/cache';
import { demoSkip } from './src/demo/server';
import { Login } from './src/Login';
import { NewTrip } from './src/NewTrip';
import { Profile } from './src/Profile';
import { allowNotifications, notificationsSignedOut } from './src/push';
import { Ride } from './src/Ride';
import { Riders } from './src/Riders';
import { useColors } from './src/theme';
import { Button, T } from './src/ui';

export default function App() {
  const [fonts] = useFonts({ AnekMalayalam_400Regular, AnekMalayalam_500Medium, AnekMalayalam_700Bold, AnekMalayalam_800ExtraBold });
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {fonts ? <Main /> : <View style={{ flex: 1, backgroundColor: '#2B1748' }} />}
    </SafeAreaProvider>
  );
}

function Main() {
  const c = useColors();
  const { bottom } = useSafeAreaInsets();
  const [boot, setBoot] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [places, setPlaces] = useState<Places | null>(null);
  const [user, setUser] = useState<User | null>(null); // logged in, profile maybe unfinished
  const [me, setMe] = useState<Me | null>(null);
  const [skipped, setSkipped] = useState(''); // a finished ride they chose not to rate
  const [tab, setTab] = useState<'trip' | 'you'>('trip');

  const [behind, setBehind] = useState(false); // started without internet, from the saved copy

  const signedOut = useCallback(() => { setUser(null); setMe(null); setTab('trip'); notificationsSignedOut(); }, []);
  const refresh = useCallback(async () => {
    const m = await api<Me>('GET', '/me');
    setUser(m.user);
    setMe(m);
    keep({ me: m, ride: saved().ride?.data.id === m.matchId ? saved().ride : undefined });
    if (m.trip) allowNotifications();
  }, []);
  const start = useCallback(async () => {
    setBoot('loading');
    let shown = false;
    try {
      // Show what the phone remembers straight away, then catch up with the server.
      const old = !DEMO && (await loadToken()) ? await loadSaved() : {};
      if (old.places && old.me) {
        setPlaces(old.places);
        setUser(old.me.user);
        setMe(old.me);
        setBoot('ready');
        shown = true;
      }
      const p = await api<Places>('GET', '/places');
      setPlaces(p);
      keep({ places: p });
      // An expired login is cleared by api(), and the login screen shows.
      if (await loadToken()) await refresh().catch(async (e) => { if (await loadToken()) throw e; });
      setBoot('ready');
    } catch {
      if (shown) setBehind(true);
      else setBoot('offline');
    }
  }, [refresh]);

  useEffect(() => { whenSignedOut(signedOut); start(); }, []);
  useEffect(() => {
    if (!behind) return;
    const t = setInterval(() => refresh().then(() => setBehind(false)).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [behind, refresh]);
  useEffect(() => {
    const s = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'trip') return false;
      setTab('trip');
      return true;
    });
    return () => s.remove();
  }, [tab]);

  const onUser = async (u: User) => {
    setUser(u);
    if (u.name) await refresh();
  };

  if (boot !== 'ready' || !places) {
    return (
      <View style={{ flex: 1, backgroundColor: c.field, justifyContent: 'center', padding: 28, gap: 14 }}>
        <T w="heavy" size={44} color={c.onField}>Koode</T>
        {boot === 'loading' ? <ActivityIndicator color={c.onField} style={{ alignSelf: 'flex-start' }} /> : (
          <>
            <T color={c.onField}>No connection to Koode.</T>
            <T color={c.onFieldDim}>Check your internet and try again. Airport Wi-Fi often needs you to sign in first.</T>
            {__DEV__ && <T size={14} color={c.onFieldDim}>For development: is the server running at {SERVER}, and is this phone on the same Wi-Fi?</T>}
            <Button label="Try again" onPress={start} />
          </>
        )}
      </View>
    );
  }
  if (!user?.name || !me) return <Login user={user} countries={places.countries} onUser={onUser} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flex: 1 }}>
        {tab === 'you' ? <Profile me={me} onOut={DEMO ? () => { signedOut(); start(); } : signedOut} />
          : me.matchId && me.matchId !== skipped ? <Ride key={me.matchId} id={me.matchId} trip={me.trip} onChange={refresh} onSkip={async () => { const id = me.matchId!; if (DEMO) demoSkip(); await refresh(); setSkipped(id); }} />
            : me.trip ? <Riders key={me.trip.id} trip={me.trip} onChange={refresh} />
              : <NewTrip places={places} user={me.user} onDone={refresh} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, backgroundColor: c.bg, paddingBottom: bottom }}>
        {([['trip', 'navigation', 'Trip'], ['you', 'user', 'You']] as const).map(([k, icon, label]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => { setTab(k); refresh().catch(() => {}); }}
            style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name={icon} size={21} color={tab === k ? c.accent : c.dim} />
            <T size={13} w={tab === k ? 'bold' : 'medium'} color={tab === k ? c.accent : c.dim}>{label}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
