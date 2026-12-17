import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { forget } from './cache';
import { demoApi } from './demo/server';

// The browser version has no server: sample riders live inside the page.
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

export type Gender = 'woman' | 'man' | 'other';
export type User = { id: string; phone: string; name: string | null; gender: Gender | null; rating: number | null; rides: number };
export type Place = { id: string; name: string; lat: number; lng: number; kind?: 'airport' | 'station'; meet?: string; terminals?: { id: string; name: string; exitMin: number }[] };
export type Country = { code: string; name: string; min: number; max: number };
export type Places = { origins: Place[]; areas: Place[]; countries: Country[]; demo: boolean };
export type Trip = {
  id: string; origin: Place; dest: Place; flight: string | null; terminal: string | null; readyAt: number;
  people: number; bags: number; womenOnly: boolean; status: string;
};
export type PastRide = { id: string; from: string; to: string; at: number; with: string; share: number; saved: number };
export type Me = { user: User; trip: Trip | null; matchId: string | null; rides: PastRide[] };
export type Rider = {
  tripId: string; requestId: string | null; state: 'new' | 'asked' | 'askedYou'; name: string; gender: Gender;
  sample: boolean; rating: number | null; rides: number; dest: string; terminal: string | null; around: number; people: number; bags: number;
  meFirst: boolean; detourMin: number; share: number; solo: number;
};
export type Message = { id: number; mine: boolean; body: string; at: number };
export type Ride = {
  id: string; status: 'active' | 'done' | 'ended'; origin: Place; meet: { text: string; walk: boolean }; detourMin: number; rideMin: number;
  meFirst: boolean; estTotal: number; estShare: number; solo: number;
  part: number; extras: { name: string; price: number; who: 'both' | 'me' | 'them' }[]; // how to split the real fare
  km: { me: number; them: number } | null; // null on rides from before distances were saved
  me: { dest: Place; readyAt: number; landedAt: number | null; sharedNumber: boolean };
  them: {
    name: string; gender: Gender; sample: boolean; rating: number | null; rides: number; dest: Place; readyAt: number;
    flight: string | null; terminal: string | null; people: number; bags: number; landedAt: number | null; sharedNumber: boolean; phone: string | null;
  };
  booker: 'me' | 'them' | null; rated: boolean; messages: Message[];
};

// On a phone in Expo Go, the server runs on the same computer as Expo, so its
// address is already known. Set EXPO_PUBLIC_API_URL for anything else.
function findServer() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  if (Platform.OS === 'web') return `http://${window.location.hostname}:4000`;
  return `http://${Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'}:4000`;
}
export const SERVER = findServer();

const KEY = 'koode.token';
let token: string | null = null;
let onSignedOut = () => {};
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };

// The login token lives in the phone's secure storage. The web preview has none, so it forgets.
export async function loadToken() {
  if (DEMO) return 'demo';
  if (Platform.OS !== 'web') token = await SecureStore.getItemAsync(KEY);
  return token;
}
export async function setToken(t: string | null) {
  token = t;
  if (!t) await forget();
  if (Platform.OS === 'web') return;
  if (t) await SecureStore.setItemAsync(KEY, t);
  else await SecureStore.deleteItemAsync(KEY);
}

export const NO_INTERNET = 'Can’t reach Koode. Check your internet connection.';

export async function api<T = { ok: true }>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<T> {
  if (DEMO) return demoApi(method, path, body);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 12000);
  let res: Response;
  let data: any;
  try {
    res = await fetch(SERVER + path, {
      method, signal: stop.signal,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    data = await res.json();
  } catch (e) {
    if (__DEV__) console.warn(`${method} ${path} failed:`, e);
    throw new Error(NO_INTERNET);
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && token) {
    await setToken(null);
    onSignedOut();
  }
  if (!res.ok) throw new Error(data?.error ?? 'Something went wrong. Try again.');
  return data as T;
}
