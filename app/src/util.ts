import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import type { Place } from './api';

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

// Every time in the app is Kerala time, whatever the phone is set to: people
// often post from abroad, and tickets show the local landing time.
export const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
const kerala = (ms: number) => new Date(ms + IST); // read it with the getUTC functions
export const dayStart = (ms: number) => Math.floor((ms + IST) / DAY) * DAY - IST;

export function clock(ms: number) {
  const d = kerala(ms);
  return `${d.getUTCHours() % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${d.getUTCHours() < 12 ? 'am' : 'pm'}`;
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function day(ms: number) {
  const away = (dayStart(ms) - dayStart(Date.now())) / DAY;
  if (away === 0) return 'Today';
  if (away === 1) return 'Tomorrow';
  const d = kerala(ms);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// The same split as the server's: shared tolls and fees are halved, and the rest goes by distance.
export function myShare(fare: number, part: number, extras: { price: number; who: string }[]) {
  const all = extras.reduce((n, x) => n + x.price, 0);
  const own = extras.reduce((n, x) => n + (x.who === 'both' ? x.price / 2 : x.who === 'me' ? x.price : 0), 0);
  return Math.round(fare > all ? own + (fare - all) * part : (fare * own) / (all || 1));
}

// Uber's link takes one drop.
export const uberLink = (from: Place, to: Place) =>
  `https://m.uber.com/ul/?action=setPickup&pickup[latitude]=${from.lat}&pickup[longitude]=${from.lng}&pickup[nickname]=${encodeURIComponent(from.name)}` +
  `&dropoff[latitude]=${to.lat}&dropoff[longitude]=${to.lng}&dropoff[nickname]=${encodeURIComponent(to.name)}`;

// Opens another app. Throws the fallback text if nothing could open it.
export async function openLink(url: string, fallback: string) {
  if (Platform.OS === 'web') {
    const a = Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener' });
    document.body.append(a);
    a.click();
    a.remove();
    if (!url.startsWith('https:')) throw new Error(fallback);
    return;
  }
  try { await Linking.openURL(url); } catch { throw new Error(fallback); }
}

// Loads now, then keeps refreshing while the app is in front. Starts from a saved copy if there is one.
export function usePoll<T>(load: () => Promise<T>, everyMs: number, first: T | null = null) {
  const [data, setData] = useState<T | null>(first);
  const [error, setError] = useState('');
  const latest = useRef(load);
  latest.current = load;
  const alive = useRef(true);
  const turn = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const d = await latest.current();
      if (alive.current && mine === turn.current) { setData(d); setError(''); }
    } catch (e) {
      if (alive.current && mine === turn.current) setError((e as Error).message);
    }
  }, []);
  // Use the fresh copy an action returned, and ignore any older refresh still in flight.
  const put = useCallback((d: T) => { turn.current++; setData(d); setError(''); }, []);
  useEffect(() => {
    alive.current = true;
    refresh();
    const t = setInterval(() => AppState.currentState !== 'background' && refresh(), everyMs);
    return () => { alive.current = false; clearInterval(t); };
  }, [everyMs, refresh]);
  return { data, error, refresh, put };
}

// Runs one button action at a time and keeps its error message.
export function useAction() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const running = useRef(false);
  const run = async (name: string, fn: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setBusy(name);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      running.current = false;
      setBusy('');
    }
  };
  return { busy, error, setError, run };
}
