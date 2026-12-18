import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, Rider, Trip } from './api';
import { useColors } from './theme';
import { Button, Problem, Sheet, T, Tag } from './ui';
import { clock, day, openLink, rupees, uberLink, useAction, usePoll } from './util';
import { ChangeTime } from './When';

export const trust = (r: { rating: number | null; rides: number }) =>
  r.rating ? `${r.rating.toFixed(1)} ★ from ${r.rides} ${r.rides === 1 ? 'ride' : 'rides'}` : 'New rider';
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Riders({ trip, onChange }: { trip: Trip; onChange: () => Promise<void> }) {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  const { data, error, refresh } = usePoll(() => api<{ riders: Rider[]; matchId: string | null }>('GET', `/trips/${trip.id}/matches`), 4000);
  const { busy, error: failed, run } = useAction();
  const [cancelling, setCancelling] = useState(false);
  const [changing, setChanging] = useState(false);

  useEffect(() => { if (data?.matchId) onChange(); }, [data?.matchId]);

  const act = (r: Rider, what: 'ask' | 'accept' | 'decline') => run(what + r.tripId, async () => {
    if (what === 'ask') await api('POST', `/trips/${trip.id}/ask`, { tripId: r.tripId });
    else await api('POST', `/requests/${r.requestId}/${what}`);
    if (what === 'accept') await onChange();
    else await refresh();
  });

  return (
    <>
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 28 }}>
        <View style={{ backgroundColor: c.field, paddingTop: top + 20, paddingHorizontal: 20, paddingBottom: 18, gap: 4 }}>
          <T w="heavy" size={30} color={c.onField}>{trip.origin.name} to {trip.dest.name}</T>
          <T color={c.onFieldDim}>{day(trip.readyAt)}, {clock(trip.readyAt)}{trip.womenOnly ? ', women only' : ''}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24 }}>
            <Button kind="text" label="Change time" icon="clock" color={c.onField} style={{ paddingHorizontal: 0 }} onPress={() => setChanging(true)} />
            <Button kind="text" label="Cancel trip" icon="x" color={c.onField} style={{ paddingHorizontal: 0 }} onPress={() => setCancelling(true)} />
          </View>
        </View>

        <View style={{ padding: 16, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <Problem text={failed || error} />
          {!data && !error && <ActivityIndicator color={c.action} style={{ marginTop: 40 }} />}
          {data && data.riders.length === 0 && (
            <View style={{ alignItems: 'center', paddingVertical: 56, gap: 8 }}>
              <T w="heavy" size={24}>No one yet</T>
              <T color={c.dim} style={{ textAlign: 'center' }}>Riders going your way will show up here.</T>
            </View>
          )}
          {data?.riders.map((r) => (
            <View key={r.tripId} style={{ borderRadius: 20, backgroundColor: c.soft, padding: 18, gap: 14 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T w="heavy" size={21} lines={1} style={{ flexShrink: 1 }}>{r.name}</T>
                    {r.sample && <Tag>Sample</Tag>}
                  </View>
                  <T size={15} color={c.dim}>{r.dest}, {clock(r.around)}</T>
                  <T size={15} color={c.dim}>{trust(r)}, {count(r.people, 'person', 'people')}, {count(r.bags, 'bag', 'bags')}</T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T w="heavy" size={26}>{rupees(r.share)}</T>
                  <T size={14} color={c.dim}>{r.meFirst || !r.detourMin ? 'On your way' : `+${r.detourMin} min`}</T>
                </View>
              </View>
              {r.state === 'askedYou' ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button kind="text" label="Decline" style={{ flex: 1 }} busy={busy === 'decline' + r.tripId} onPress={() => act(r, 'decline')} />
                  <Button label="Accept" style={{ flex: 1 }} busy={busy === 'accept' + r.tripId} onPress={() => act(r, 'accept')} />
                </View>
              ) : r.state === 'asked' ? <T w="medium" color={c.dim} style={{ textAlign: 'center' }}>Waiting for {r.name}</T>
                : <Button label={`Ask ${r.name}`} busy={busy === 'ask' + r.tripId} onPress={() => act(r, 'ask')} />}
            </View>
          ))}
          {(data || error) && <Button kind="text" label="Book a cab alone" color={c.dim} onPress={() => run('uber', () => openLink(uberLink(trip.origin, trip.dest), 'Couldn’t open Uber. Open it from your home screen.'))} />}
        </View>
      </ScrollView>
      <ChangeTime trip={trip} open={changing} onClose={() => setChanging(false)} onDone={async () => { await onChange(); await refresh(); }}
        note="" />
      <Sheet open={cancelling} onClose={() => setCancelling(false)} title="Cancel this trip?">
        <T color={c.dim}>Riders won’t see it any more.</T>
        <Button label="Cancel trip" busy={busy === 'cancel'} onPress={() => run('cancel', async () => { await api('DELETE', `/trips/${trip.id}`); setCancelling(false); await onChange(); })} />
        <Button kind="soft" label="Keep it" onPress={() => setCancelling(false)} />
      </Sheet>
    </>
  );
}
