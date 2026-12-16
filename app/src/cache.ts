import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { Me, Places, Ride } from './api';

// What the phone remembers, so a ride still shows without internet.
// Logging out clears it. The browser keeps it only until the page closes.
type Saved = { places?: Places; me?: Me; ride?: { data: Ride; at: number } };
const KEY = 'koode.saved';
const disk = Platform.OS !== 'web';
let mem: Saved = {};
let written = { ride: '', at: 0 };

export const saved = () => mem;
export async function loadSaved() {
  try {
    if (disk) mem = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}');
  } catch { mem = {}; }
  return mem;
}
export function keep(part: Saved) {
  mem = { ...mem, ...part };
  if (!disk) return;
  // A ride refreshes every few seconds, so write it only when it changed or the copy is a minute old.
  if ('ride' in part && Object.keys(part).length === 1) {
    const ride = JSON.stringify(part.ride?.data ?? null);
    if (ride === written.ride && Date.now() - written.at < 60_000) return;
    written = { ride, at: Date.now() };
  }
  AsyncStorage.setItem(KEY, JSON.stringify(mem)).catch(() => {});
}
export async function forget() {
  mem = {};
  written = { ride: '', at: 0 };
  if (disk) await AsyncStorage.removeItem(KEY).catch(() => {});
}
