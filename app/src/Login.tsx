import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, Country, DEMO, Gender, setToken, User } from './api';
import { RoadArt } from './RoadArt';
import { useColors } from './theme';
import { Button, Chip, Field, Note, Problem, Screen, Sheet, T } from './ui';
import { useAction } from './util';

export function Login({ user, countries, onUser }: { user: User | null; countries: Country[]; onUser: (u: User) => void }) {
  const c = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState(countries[0]);
  const [picking, setPicking] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [adult, setAdult] = useState(false);
  const { busy, error, setError, run } = useAction();

  const send = () => run('send', async () => {
    await api('POST', '/auth/request', { phone, country: country.code });
    setCode('');
    setStep('code');
  });
  // Runs by itself at the sixth digit. The button is there to try again, say after losing internet.
  const verify = (typed = code) => run('verify', async () => {
    const r = await api<{ token: string; user: User }>('POST', '/auth/verify', { phone, country: country.code, code: typed });
    await setToken(r.token);
    onUser(r.user);
  });
  const save = () => run('save', async () => {
    const r = await api<{ user: User }>('PUT', '/me', { name, gender, adult });
    onUser(r.user);
  });

  return (
    <Screen style={{ backgroundColor: c.bg }}><ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: c.field, paddingTop: top + 28 }}>
        <View style={{ paddingHorizontal: 24, gap: 6 }}>
          <T w="heavy" size={44} color={c.onField}>Koode</T>
          <T size={18} color={c.onFieldDim}>Going the same way? Share one cab and split the fare.</T>
        </View>
        <RoadArt />
      </View>
      <View style={{ padding: 24, paddingBottom: bottom + 24, gap: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        {user ? (
          <>
            <T w="heavy" size={24}>About you</T>
            {DEMO && <Note icon="info">Try-out version: the riders are samples, and what you type stays in this browser.</Note>}
            <Field label="Your name" value={name} onChangeText={setName} maxLength={40} autoComplete="name" hint="Riders see only your first name." />
            <View style={{ gap: 6 }}>
              <T w="medium" size={15}>I am a</T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['woman', 'man', 'other'] as const).map((g) => (
                  <Chip key={g} grow label={{ woman: 'Woman', man: 'Man', other: 'Other' }[g]} on={gender === g} onPress={() => setGender(g)} />
                ))}
              </View>
              <T size={14} color={c.dim}>Used for women-only matching. You can’t change it later.</T>
            </View>
            <Chip label={adult ? '✓  I’m 18 or older' : 'I’m 18 or older'} on={adult} onPress={() => setAdult(!adult)} />
            <Problem text={error} />
            <Button label="Start" busy={busy === 'save'} disabled={name.trim().length < 2 || !gender || !adult} onPress={save} />
          </>
        ) : step === 'phone' ? (
          <>
            <View style={{ gap: 6 }}>
              <T w="medium" size={15}>Country</T>
              <Chip label={`${country.name} (+${country.code})`} on={false} onPress={() => setPicking(true)} />
            </View>
            <Field label="Mobile number" value={phone} onChangeText={(v) => setPhone(v.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad"
              autoComplete="tel" placeholder={`${country.max}-digit number`} maxLength={20} hint="We’ll text you a code. Other riders won’t see your number." />
            <Problem text={error} />
            <Button label="Send code" busy={busy === 'send'} disabled={phone.replace(/\D/g, '').length < country.min} onPress={send} />
            <Sheet open={picking} onClose={() => setPicking(false)} title="Where is your number from?">
              <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
                {countries.map((x) => (
                  <Pressable key={x.code} accessibilityRole="button" onPress={() => { setCountry(x); setPicking(false); }}
                    style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: c.line }}>
                    <T w={x.code === country.code ? 'bold' : 'medium'} size={17}>{x.name}</T>
                    <T color={c.dim}>+{x.code}</T>
                  </Pressable>
                ))}
              </ScrollView>
            </Sheet>
          </>
        ) : (
          <>
            <Field label={`Code sent to ${phone.trim().startsWith('+') ? '' : `+${country.code} `}${phone}`} value={code} onChangeText={(v) => { const d = v.replace(/\D/g, ''); setCode(d); if (d.length === 6 && d !== code) verify(d); }} keyboardType="number-pad"
              autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} autoFocus style={{ letterSpacing: 8, fontSize: 24 }} />
            <Problem text={error} />
            <Button label="Log in" busy={busy === 'verify'} disabled={code.length < 6} onPress={() => verify()} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Button kind="text" label="Change number" onPress={() => { setStep('phone'); setError(''); }} />
              <Button kind="text" label="Send again" busy={busy === 'send'} onPress={send} />
            </View>
          </>
        )}
      </View>
    </ScrollView></Screen>
  );
}
