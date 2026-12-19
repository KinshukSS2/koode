import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, DEMO, Me, setToken } from './api';
import { trust } from './Riders';
import { useColors } from './theme';
import { Button, Problem, Sheet, T } from './ui';
import { day, rupees, useAction } from './util';

export function Profile({ me, onOut }: { me: Me; onOut: () => void }) {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  const [deleting, setDeleting] = useState(false);
  const { busy, error, run } = useAction();
  const saved = me.rides.reduce((n, r) => n + r.saved, 0);
  const out = (method: 'POST' | 'DELETE', path: string) => run(path, async () => {
    await api(method, path);
    await setToken(null);
    onOut();
  });
  return (
    <>
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 28 }}>
        <View style={{ backgroundColor: c.field, paddingTop: top + 20, paddingHorizontal: 20, paddingBottom: 22, gap: 2 }}>
          <T w="heavy" size={32} color={c.onField}>{me.user.name}</T>
          <T color={c.onFieldDim}>{me.user.phone.replace(/(\+91)(\d{5})/, '$1 $2 ')}</T>
          <T color={c.onFieldDim}>{trust(me.user)}</T>
        </View>
        <View style={{ padding: 20, gap: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <View>
            <T color={c.dim}>Saved by sharing, estimated</T>
            <T w="heavy" size={44} color={c.save}>{rupees(saved)}</T>
          </View>
          <T w="heavy" size={20}>Past rides</T>
          {me.rides.length === 0 && <T color={c.dim}>Rides you share will be listed here.</T>}
          {me.rides.map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', gap: 12, borderBottomWidth: 1, borderColor: c.line, paddingBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <T w="bold">{r.from} to {r.to}</T>
                <T size={15} color={c.dim}>{day(r.at)}, with {r.with}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T w="bold">{rupees(r.share)}</T>
                <T size={14} color={c.save}>Saved {rupees(r.saved)}</T>
              </View>
            </View>
          ))}
          <Problem text={error} />
          {!DEMO && <Button kind="soft" icon="log-out" label="Log out" busy={busy === '/auth/logout'} onPress={() => out('POST', '/auth/logout')} />}
          <Button kind="text" label={DEMO ? 'Start over' : 'Delete my account'} onPress={() => setDeleting(true)} />
        </View>
      </ScrollView>
      <Sheet open={deleting} onClose={() => setDeleting(false)} title={DEMO ? 'Start over?' : 'Delete your account?'}>
        <T color={c.dim}>{DEMO ? 'This clears your name, trip and past rides from this browser.' : 'This removes your name, number and messages, cancels your trip and ends any match. It can’t be undone.'}</T>
        <Problem text={error} />
        <Button label={DEMO ? 'Start over' : 'Delete account'} busy={busy === '/me'} onPress={() => out('DELETE', '/me')} />
        <Button kind="soft" label={DEMO ? 'Go back' : 'Keep my account'} onPress={() => setDeleting(false)} />
      </Sheet>
    </>
  );
}
