import Feather from '@expo/vector-icons/Feather';
import * as Clipboard from 'expo-clipboard';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, NO_INTERNET, Place, Ride as RideData, Trip } from './api';
import { keep, saved } from './cache';
import { trust } from './Riders';
import { font, useColors } from './theme';
import { Button, Field, Note, Problem, Route, Sheet, T, Tag } from './ui';
import { clock, day, myShare, openLink, rupees, uberLink, useAction, usePoll } from './util';
import { ChangeTime } from './When';

const WAIT = 20 * 60_000;
const FAR_APART = 30 * 60_000;
const risky = /(\d[\s-]?){10}|\b(advance|gpay|g-pay|phonepe|paytm|upi|deposit)\b/i;

export function Ride({ id, trip, onChange, onSkip }: { id: string; trip: Trip | null; onChange: () => Promise<void>; onSkip: () => Promise<void> }) {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  const [old] = useState(() => (saved().ride?.data.id === id ? saved().ride! : null));
  const { data: r, error, put, refresh } = usePoll(() => api<RideData>('GET', `/matches/${id}`), 2500, old?.data ?? null);
  // Keep a copy on the phone, for when there's no internet at the airport.
  useEffect(() => { if (r && r !== old?.data) keep({ ride: { data: r, at: Date.now() } }); }, [r]);
  const { busy, error: failed, setError, run } = useAction();
  const [tab, setTab] = useState<'ride' | 'chat'>('ride');
  const [seen, setSeen] = useState(0);
  const [menu, setMenu] = useState(false);
  const [changing, setChanging] = useState(false);
  const [leaving, setLeaving] = useState<'leave' | 'report' | null>(null);
  const [reason, setReason] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 5000); return () => clearTimeout(t); }, [copied]);

  const lastId = r?.messages.at(-1)?.id ?? 0;
  useEffect(() => { if (tab === 'chat') setSeen(lastId); }, [tab, lastId]);
  if (!r) return <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24 }}>{error ? <Problem text={error} /> : <ActivityIndicator color={c.action} />}</View>;

  const them = r.them;
  const unread = r.messages.filter((m) => !m.mine && m.id > seen).length;
  const act = (what: string, body?: object) => run(what, async () => put(await api<RideData>('POST', `/matches/${id}/${what}`, body)));
  const open = (url: string, fallback: string) => { openLink(url, fallback).catch((e: Error) => setError(e.message)); };
  const offline = error === NO_INTERNET;
  const shareTrip = async () => {
    const message = `I’m sharing a cab from ${r.origin.name} to ${r.me.dest.name} with ${them.name} from Koode, ${day(r.me.readyAt).toLowerCase()} around ${clock(r.me.readyAt)}. The ride is about ${r.rideMin} minutes. I’ll message when I’m home.`;
    try {
      if (Platform.OS !== 'web') { await Share.share({ message }); return; }
      await Clipboard.setStringAsync(message);
      setCopied(true);
    } catch { setError('Couldn’t share the details from here.'); }
  };
  const end = () => run('end', async () => {
    await api('POST', `/matches/${id}/${leaving}`, leaving === 'report' ? { reason } : undefined);
    setLeaving(null);
    await onChange();
  });

  if (r.status === 'ended') {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24, gap: 14 }}>
        <T w="heavy" size={28}>This match has ended</T>
        <T color={c.dim}>Your trip is back on the list, so you can ask someone else.</T>
        <Button label="See other riders" onPress={onChange} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <View style={{ backgroundColor: c.field, paddingTop: top + 14, paddingHorizontal: 20, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T w="heavy" size={27} color={c.onField} lines={1} style={{ flexShrink: 1 }}>You and {them.name}</T>
              {them.sample && <Tag light>Sample</Tag>}
            </View>
            <T size={15} color={c.onFieldDim}>{trust(them)}{them.flight ? `, flight ${them.flight}` : ''}{them.terminal ? `, ${them.terminal}` : ''}</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Safety and more" onPress={() => setMenu(true)} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#3C2460', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="shield" size={21} color={c.onField} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 24 }} accessibilityRole="tablist">
          {(['ride', 'chat'] as const).map((k) => (
            <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)}
              style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 7, borderBottomWidth: 4, borderColor: tab === k ? '#FF7DA6' : 'transparent' }}>
              <T w="bold" size={17} color={tab === k ? c.onField : c.onFieldDim}>{k === 'ride' ? 'Ride' : 'Chat'}</T>
              {k === 'chat' && unread > 0 && <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: c.action, alignItems: 'center', justifyContent: 'center' }}><T size={13} w="bold" color={c.onAction}>{unread}</T></View>}
            </Pressable>
          ))}
        </View>
      </View>

      {(failed || error) ? <View style={{ padding: 12, paddingBottom: 0 }}><Problem text={failed || (offline ? `No internet. Last updated ${clock(saved().ride?.at ?? Date.now())}.` : error)} /></View> : null}
      {copied && <View style={{ padding: 12, paddingBottom: 0 }}><Note tone="save" icon="check">Trip details copied. Paste them in a message to your family.</Note></View>}
      {tab === 'chat'
        ? <Chat r={r} busy={busy} send={(body) => act('messages', { body })} askNumber={() => act('number')} call={(p) => open(`tel:${p}`, `Call ${p} from your phone app.`)} />
        : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 22, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
            {r.status === 'done' ? <Done r={r} busy={busy} rate={(stars) => act('rate', { stars })} finish={onChange} skip={() => run('skip', onSkip)} />
              : <Active r={r} busy={busy} act={act} open={open} leave={() => setLeaving('leave')} changeTime={trip && !r.me.landedAt ? () => setChanging(true) : undefined} />}
          </ScrollView>
        )}

      {trip && <ChangeTime trip={trip} open={changing} onClose={() => setChanging(false)} onDone={async () => { await onChange(); await refresh(); }}
        note={`${them.name} will get a message with your new time.`} />}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Safety and more">
        <Button kind="soft" icon="share-2" label={Platform.OS === 'web' ? 'Copy trip details for family' : 'Send trip details to family'} onPress={() => { setMenu(false); shareTrip(); }} />
        <Button icon="phone-call" label="Call 112 (emergency)" onPress={() => { setMenu(false); open('tel:112', 'Call 112 from your phone app.'); }} />
        {r.status === 'active' && r.booker === 'me' && <Button kind="soft" icon="x" label="I can’t book the cab" onPress={() => { setMenu(false); act('unbook'); }} />}
        {r.status === 'active' && <Button kind="soft" icon="log-out" label="Leave this match" onPress={() => { setMenu(false); setLeaving('leave'); }} />}
        <Button kind="soft" icon="flag" label={`Report and block ${them.name}`} onPress={() => { setMenu(false); setLeaving('report'); }} />
      </Sheet>
      <Sheet open={!!leaving} onClose={() => setLeaving(null)} title={leaving === 'report' ? `Report ${them.name}?` : 'Leave this match?'}>
        {leaving === 'report'
          ? <Field label="What happened?" value={reason} onChangeText={setReason} maxLength={500} multiline style={{ minHeight: 90, paddingTop: 12 }} hint="This ends the match, and you’ll never be matched again." />
          : <T color={c.dim}>You’ll both go back to finding riders.</T>}
        <Problem text={failed} />
        <Button label={leaving === 'report' ? 'Report and block' : 'Leave match'} disabled={leaving === 'report' && !reason.trim()} busy={busy === 'end'} onPress={end} />
        <Button kind="soft" label="Go back" onPress={() => setLeaving(null)} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}

type Act = (what: string, body?: object) => void;
type Open = (url: string, fallback: string) => void;
type Part = { r: RideData; busy: string; act: Act; open: Open };

// One thing to do at a time. Everything else is behind the shield button.
function Active({ r, busy, act, open, leave, changeTime }: Part & { leave: () => void; changeTime?: () => void }) {
  const c = useColors();
  const [now, setNow] = useState(Date.now());
  const [finishing, setFinishing] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [fare, setFare] = useState('');
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  const { me, them } = r;
  const both = !!(me.landedAt && them.landedAt);
  const waiting = !!me.landedAt && !them.landedAt;
  // The wait starts when both should be there, not when the first one arrives.
  const left = me.landedAt ? Math.ceil((Math.max(me.landedAt, them.readyAt) + WAIT - now) / 60000) : 0;
  const late = waiting && left <= 0;
  const gap = them.readyAt - me.readyAt;
  const far = !me.landedAt && !them.landedAt && Math.abs(gap) > FAR_APART;
  // Uber's link takes one drop, so it opens with the last stop and the other is added there.
  const last = r.meFirst ? them.dest : me.dest;
  const first = r.meFirst ? me.dest : them.dest;
  const stops = [{ name: me.dest.name, who: 'You', mine: true }, { name: them.dest.name, who: them.name, mine: false }];
  if (!r.meFirst) stops.reverse();
  const uber = (to: Place) => open(uberLink(r.origin, to), 'Couldn’t open Uber. Open it from your home screen.');

  return (
    <>
      <View style={{ gap: 4 }}>
        <T w="heavy" size={26}>{r.meet.text}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={17} color={c.dim}>{day(me.readyAt)}, {clock(me.readyAt)}</T>
          {changeTime && <Button kind="text" label="Change time" color={c.accent} onPress={changeTime} />}
        </View>
        {r.meet.walk && <T size={15} color={c.dim}>A 5 minute walk from domestic.</T>}
      </View>

      {far && <Note tone="warn" icon="clock">{them.name} is now {Math.round(Math.abs(gap) / 60000)} minutes {gap > 0 ? 'after' : 'before'} you.</Note>}
      {late && <Note tone="warn" icon="clock">{them.name} is over 20 minutes late. You’re free to go.</Note>}
      {waiting && !late && <Note icon="clock">{them.readyAt > now ? `${them.name} is due around ${clock(them.readyAt)}.` : `Waiting for ${them.name}. You can go in ${left} min.`}</Note>}
      {!waiting && them.landedAt && !r.booker && <Note tone="save" icon="check">{both ? 'You’re both here.' : `${them.name} is here.`}</Note>}
      {r.booker === 'them' && <Note tone="save" icon="check">{them.name} is booking the cab.</Note>}

      <Route from={r.origin.name} stops={stops} />

      <Pressable accessibilityRole="button" accessibilityLabel="Split the fare" onPress={() => setSplitting(true)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, backgroundColor: c.soft, paddingHorizontal: 18, paddingVertical: 14, opacity: pressed ? 0.7 : 1 })}>
        <T style={{ flex: 1 }} color={c.dim}>Your share, about</T>
        <T w="heavy" size={24}>{rupees(r.estShare)}</T>
        <Feather name="chevron-right" size={20} color={c.dim} />
      </Pressable>

      <View style={{ gap: 10 }}>
        {r.booker === 'me' && !late && <T size={15} color={c.dim} style={{ textAlign: 'center' }}>In Uber, go to {last.name}{first.id !== last.id ? ` and add a stop at ${first.name}` : ''}.</T>}
        {late ? <>
          <Button label="Book a cab alone" onPress={() => uber(me.dest)} />
          <Button kind="text" label="Leave this match" onPress={leave} />
        </> : <>
          {r.booker === 'me' && <Button kind={me.landedAt ? 'main' : 'soft'} icon="external-link" label="Open Uber" onPress={() => uber(last)} />}
          {!me.landedAt && <Button label="I’m here" busy={busy === 'landed'} onPress={() => act('landed')} />}
          {me.landedAt && !r.booker && <Button kind={both ? 'main' : 'soft'} label="I’ll book the cab" busy={busy === 'book'} onPress={() => act('book')} />}
          {far && <Button kind="text" label="Find someone else" onPress={leave} />}
        </>}
        {me.landedAt && r.booker && <Button kind="soft" label="Finish ride" onPress={() => setFinishing(true)} />}
      </View>

      <Sheet open={splitting} onClose={() => setSplitting(false)} title="Split the fare">
        <SplitFare r={r} typed={fare} setTyped={setFare} send={(body) => { act('messages', { body }); setSplitting(false); }} />
      </Sheet>
      <Sheet open={finishing} onClose={() => setFinishing(false)} title="Did you share the cab?">
        <Button label="Yes, finish" onPress={() => { setFinishing(false); act('finish'); }} />
        <Button kind="soft" label="No, leave this match" onPress={() => { setFinishing(false); leave(); }} />
      </Sheet>
    </>
  );
}

// Works out who pays what from the real fare. Nothing is saved: the money is between the two of them.
function SplitFare({ r, typed, setTyped, send }: { r: RideData; typed: string; setTyped: (v: string) => void; send: (body: string) => void }) {
  const c = useColors();
  const { them, extras } = r;
  const fare = Number(typed) || r.estTotal;
  const mine = myShare(fare, r.part, extras);
  const rows = [{ who: 'You', km: r.km?.me, pays: mine }, { who: them.name, km: r.km?.them, pays: fare - mine }];
  const list = (who: string) => extras.filter((x) => x.who === who).map((x) => `${rupees(x.price)} ${x.name}`).join(' and ');
  return (
    <>
      <Field label="Total paid to the driver (₹)" value={typed} onChangeText={(v) => setTyped(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={5} placeholder={`About ${r.estTotal}`} />
      {rows.map((x) => (
        <View key={x.who} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T w="bold" size={18}>{x.who}</T>
            <T size={14} color={c.dim}>{x.km ? `${Math.round(x.km)} km, ` : ''}{Math.round((x.pays / fare) * 100)}%</T>
          </View>
          <T w="heavy" size={28}>{rupees(x.pays)}</T>
        </View>
      ))}
      <T size={14} color={c.dim}>
        Split by distance.{list('both') ? ` ${list('both')} halved.` : ''}{list('me') ? ` ${list('me')} is yours.` : ''}{list('them') ? ` ${list('them')} is ${them.name}’s.` : ''} Map data: OpenStreetMap.
      </T>
      {!!typed && <Button label={`Send to ${them.name}`} onPress={() => send(`The fare was ${rupees(fare)}. Your share is ${rupees(fare - mine)} and mine is ${rupees(mine)}.`)} />}
    </>
  );
}

function Done({ r, busy, rate, finish, skip }: { r: RideData; busy: string; rate: (n: number) => void; finish: () => Promise<void>; skip: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 16 }}>
      <View style={{ borderRadius: 22, backgroundColor: c.saveSoft, padding: 22 }}>
        <T color={c.save}>Sharing saved you about</T>
        <T w="heavy" size={56} color={c.save}>{rupees(r.solo - r.estShare)}</T>
        <T color={c.save}>Around {rupees(r.estShare)} instead of {rupees(r.solo)}.</T>
      </View>
      {r.rated ? <Button label="Plan another trip" onPress={finish} /> : (
        <View style={{ gap: 10 }}>
          <T w="heavy" size={20}>How was sharing with {r.them.name}?</T>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} ${n === 1 ? 'star' : 'stars'}`} disabled={!!busy} onPress={() => rate(n)}
                style={({ pressed }) => ({ flex: 1, height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.line : c.soft })}>
                <T w="bold" size={18}>{n} ★</T>
              </Pressable>
            ))}
          </View>
          <Button kind="text" label="Not now" onPress={skip} />
        </View>
      )}
    </View>
  );
}

function Chat({ r, busy, send, askNumber, call }: { r: RideData; busy: string; send: (b: string) => void; askNumber: () => void; call: (p: string) => void }) {
  const c = useColors();
  const [text, setText] = useState('');
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const live = r.status === 'active';
  const quick = [r.origin.kind === 'airport' ? 'I’ve landed' : 'I’m here', 'At the meeting point', 'Running 10 min late', 'How many bags?'];
  const post = (b: string) => { if (b.trim() && !busy) { send(b.trim()); setText(''); } };
  const warn = r.status === 'active' && (risky.test(text) || r.messages.some((m) => !m.mine && risky.test(m.body)));
  const { them, me } = r;
  return (
    <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      {live && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.line }}>
          <T size={14} color={c.dim} style={{ flex: 1 }}>
            {them.phone ? `${them.name}: ${them.phone}` : me.sharedNumber ? `${them.name} will get your number when they share theirs.` : them.sharedNumber ? `${them.name} wants to swap numbers.` : 'Numbers stay hidden until you both agree.'}
          </T>
          {them.phone ? (!them.sample && <Button kind="text" icon="phone" label="Call" onPress={() => call(them.phone!)} />)
            : !me.sharedNumber && <Button kind="text" label="Share number" color={c.accent} busy={busy === 'number'} onPress={askNumber} />}
        </View>
      )}
      <ScrollView ref={list} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
        {r.messages.length === 0 && <T color={c.dim} style={{ textAlign: 'center' }}>Say hi and agree on bags and where to meet.</T>}
        {r.messages.map((m) => (
          <View key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '82%', borderRadius: 18, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: m.mine ? c.field : c.soft, borderBottomRightRadius: m.mine ? 5 : 18, borderBottomLeftRadius: m.mine ? 18 : 5 }}>
            <T color={m.mine ? c.onField : c.ink}>{m.body}</T>
            <T size={13} color={m.mine ? c.onFieldDim : c.dim}>{clock(m.at)}</T>
          </View>
        ))}
      </ScrollView>
      {warn && <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}><Note tone="warn" icon="alert-triangle">Don’t pay anyone before the ride. To swap numbers, use “Share number” so both are verified.</Note></View>}
      {live ? (
        <View style={{ borderTopWidth: 1, borderColor: c.line, paddingVertical: 10, gap: 10 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }}>
            {quick.map((q) => (
              <Pressable key={q} accessibilityRole="button" onPress={() => post(q)} style={{ minHeight: 44, borderRadius: 22, borderWidth: 1.5, borderColor: c.line, paddingHorizontal: 15, justifyContent: 'center' }}><T size={15} w="medium">{q}</T></Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, alignItems: 'flex-end' }}>
            <TextInput accessibilityLabel="Message" value={text} onChangeText={setText} placeholder={`Message ${them.name}`} placeholderTextColor={c.dim} maxLength={500} multiline
              style={{ flex: 1, minHeight: 48, maxHeight: 110, borderRadius: 24, backgroundColor: c.soft, color: c.ink, paddingHorizontal: 18, paddingVertical: 12, fontSize: 16, fontFamily: font.regular }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={() => post(text)} disabled={!text.trim() || !!busy}
              style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.action, opacity: text.trim() ? 1 : 0.45, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="arrow-up" size={22} color={c.onAction} />
            </Pressable>
          </View>
        </View>
      ) : <T color={c.dim} style={{ textAlign: 'center', padding: 16 }}>This chat is closed.</T>}
    </View>
  );
}
