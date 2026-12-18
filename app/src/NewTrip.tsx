import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, Place, Places, User } from './api';
import { useColors } from './theme';
import { Button, Chip, Field, Problem, Screen, Sheet, Stepper, T } from './ui';
import { useAction } from './util';
import { isPast, When } from './When';

const STEP = 15 * 60_000;

export function NewTrip({ places, user, onDone }: { places: Places; user: User; onDone: () => Promise<void> }) {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  const [from, setFrom] = useState<Place>(places.origins[0]);
  const [dest, setDest] = useState<Place | null>(null);
  const [flight, setFlight] = useState('');
  const [terminal, setTerminal] = useState('');
  const [at, setAt] = useState(() => Math.ceil((Date.now() + 3 * 3_600_000) / STEP) * STEP);
  const [people, setPeople] = useState(1);
  const [bags, setBags] = useState(1);
  const [womenOnly, setWomenOnly] = useState(false);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const { busy, error, run } = useAction();
  const airport = from.kind === 'airport';

  const past = isPast(at);
  const found = places.areas.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));

  const post = () => run('post', async () => {
    await api('POST', '/trips', { origin: from.id, dest: dest!.id, flight: airport ? flight : '', terminal: from.terminals ? terminal : undefined, readyAt: at, people, bags, womenOnly });
    await onDone();
  });

  return (
    <>
      <Screen style={{ backgroundColor: c.bg }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 28 }}>
        <View style={{ backgroundColor: c.field, paddingTop: top + 20, paddingHorizontal: 20, paddingBottom: 22, gap: 14 }}>
          <T w="heavy" size={32} color={c.onField}>Where are you headed?</T>
          <View style={{ borderRadius: 18, backgroundColor: '#3C2460', paddingHorizontal: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 }}>
              <View style={{ width: 13, height: 13, borderRadius: 3, borderWidth: 3, borderColor: c.onField }} />
              <T w="bold" size={18} color={c.onField} lines={1}>{from.name}</T>
            </View>
            <View style={{ height: 1, backgroundColor: '#5B4183', marginLeft: 25 }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Choose drop area" onPress={() => setPicking(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 }}>
              <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: '#FF7DA6' }} />
              <T w="bold" size={18} color={dest ? c.onField : c.onFieldDim} style={{ flex: 1 }} lines={1}>{dest ? dest.name : 'Choose your drop area'}</T>
              <Feather name="chevron-down" size={20} color={c.onFieldDim} />
            </Pressable>
          </View>
        </View>

        <View style={{ padding: 20, gap: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <View style={{ gap: 6 }}>
            <T w="medium" size={15}>From</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {places.origins.map((o) => <Chip key={o.id} label={o.name} on={o.id === from.id} onPress={() => setFrom(o)} />)}
            </View>
          </View>

          {airport && <Field label="Flight number" value={flight} onChangeText={setFlight} placeholder="6E 6701" autoCapitalize="characters" autoCorrect={false} maxLength={8}
            hint="Only your match sees this." />}

          {from.terminals && (
            <View style={{ gap: 6 }}>
              <T w="medium" size={15}>Terminal</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {from.terminals.map((t) => <Chip key={t.id} grow label={`${t.name} (${t.id})`} on={t.id === terminal} onPress={() => setTerminal(t.id)} />)}
              </View>
            </View>
          )}

          <When at={at} setAt={setAt} airport={airport} />

          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Stepper label="People" value={people} min={1} max={3} onStep={(by) => setPeople(people + by)} />
            <Stepper label="Big bags" value={bags} min={0} max={4} onStep={(by) => setBags(bags + by)} />
          </View>

          {user.gender === 'woman' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T w="medium">Match me only with women</T>
                <T size={14} color={c.dim}>Men won’t see your trip.</T>
              </View>
              <Switch accessibilityLabel="Match me only with women" value={womenOnly} onValueChange={setWomenOnly} trackColor={{ true: c.action, false: c.line }} thumbColor="#FFFFFF" />
            </View>
          )}

          <Problem text={error} />
          <Button label="Find riders" icon="users" busy={busy === 'post'} disabled={!dest || past || (airport && flight.trim().length < 3) || (!!from.terminals && !terminal)} onPress={post} />
        </View>
      </ScrollView></Screen>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Drop area">
        <Field label="Search" value={query} onChangeText={setQuery} placeholder="Thrissur, Chalakudy…" hint="Pick an area or the nearest town, not your house." />
        <FlatList data={found} keyExtractor={(p) => p.id} style={{ height: 320, flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<T color={c.dim}>No area by that name yet. Try the nearest town.</T>}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => { setDest(item); setPicking(false); setQuery(''); }}
              style={{ minHeight: 52, justifyContent: 'center', borderBottomWidth: 1, borderColor: c.line }}>
              <T w={dest?.id === item.id ? 'bold' : 'medium'} size={17}>{item.name}</T>
            </Pressable>
          )} />
      </Sheet>
    </>
  );
}
