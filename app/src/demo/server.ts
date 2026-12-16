// The whole server, inside the app, for one person and three sample riders.
// Used only by the browser version (EXPO_PUBLIC_DEMO=1). Matching and the fare
// split are the real ones, copied from server/ by `npm run web-demo`.
import type { Me, Ride, Rider, Trip, User } from '../api';
import { clock } from '../util';
import { fareFor, planShared, RULES, splitPlan } from './logic.js';
import { AREAS, COUNTRIES, meetAt, ORIGINS, outAt, terminal } from './places.js';

type Plan = Awaited<ReturnType<typeof planShared>>;
type Sample = { id: string; name: string; gender: 'woman' | 'man'; dest: string; at: number; bags: number; flight: string | null; terminal: string | null; state: 'new' | 'asked'; plan: Plan };
type Todo = { at: number; do: 'accept' | 'say' | 'land' | 'number'; arg: string };
type State = { user: User; trip: Trip | null; riders: Sample[]; ride: Ride | null; rides: Me['rides']; blocked: string[]; todo: Todo[]; n: number };

const KEY = 'koode.demo.v1';
const MIN = 60_000;
const SAMPLES = [
  { id: 'anjali', name: 'Anjali', gender: 'woman', offset: 10 },
  { id: 'rahul', name: 'Rahul', gender: 'man', offset: -15 },
  { id: 'meera', name: 'Meera', gender: 'woman', offset: 20 },
] as const;

const fresh = (): State => ({
  user: { id: 'me', phone: 'Browser version', name: null, gender: null, rating: null, rides: 0 },
  trip: null, riders: [], ride: null, rides: [], blocked: [], todo: [], n: 1,
});
let s: State = fresh();
try {
  const saved = localStorage.getItem(KEY);
  if (saved) s = { ...fresh(), ...JSON.parse(saved) };
  // Trips saved before terminals were added.
  if (s.trip) s.trip.terminal ??= null;
  if (s.ride) s.ride.meet ??= { text: s.ride.origin.meet ?? '', walk: false };
  if (s.ride) { s.ride.part ??= s.ride.estShare / s.ride.estTotal; s.ride.extras ??= []; s.ride.km ??= null; }
  s.riders = s.riders.filter((x) => x.plan.extras); // and before tolls
  // A ride saved at the payment step, from when the app had one.
  if ((s.ride?.status as string) === 'fare') s.ride!.status = 'active';
} catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };

const need = (ok: unknown, message: string) => { if (!ok) throw new Error(message); };
const later = (ms: number, what: Todo['do'], arg = '') => s.todo.push({ at: Date.now() + ms, do: what, arg });
const say = (mine: boolean, body: string) => s.ride?.messages.push({ id: s.n++, mine, body, at: Date.now() });
const place = (id: string) => AREAS.find((a) => a.id === id)!;

// Sample riders act a few seconds later. What's due runs on the next refresh, so a reload loses nothing.
function catchUp() {
  for (;;) {
    const i = s.todo.findIndex((t) => t.at <= Date.now());
    if (i < 0) return;
    const [t] = s.todo.splice(i, 1);
    const r = s.ride;
    if (t.do === 'accept') startRide(t.arg);
    else if (!r || r.status === 'done') continue;
    else if (t.do === 'say' && r.status === 'active') say(false, t.arg);
    else if (t.do === 'land') r.them.landedAt = Date.now();
    else if (t.do === 'number') { r.them.sharedNumber = true; r.them.phone = 'Sample rider'; }
  }
}

function startRide(id: string) {
  const r = s.riders.find((x) => x.id === id);
  if (!r || !s.trip || s.ride) return;
  const { plan: p, name, gender } = r;
  const t = s.trip;
  t.status = 'matched';
  s.riders.forEach((x) => { x.state = 'new'; });
  s.todo = [];
  s.ride = {
    id: `ride-${s.n++}`, status: 'active', origin: t.origin, meet: meetAt(t.origin, t.terminal, r.terminal), detourMin: p.detourMin, rideMin: p.min, meFirst: p.first === 'a',
    estTotal: p.total, estShare: splitPlan(p).a, solo: p.soloA, km: { me: p.kmA, them: p.kmB },
    part: fareFor(p.kmA) / (fareFor(p.kmA) + fareFor(p.kmB)), extras: p.extras.map((x) => ({ ...x, who: x.who === 'both' ? 'both' as const : x.who === 'a' ? 'me' as const : 'them' as const })),
    me: { dest: t.dest, readyAt: outAt(t.origin, t.terminal, t.readyAt), landedAt: null, sharedNumber: false },
    them: { name, gender, sample: true, rating: null, rides: 0, dest: place(r.dest), readyAt: r.at, flight: r.flight, terminal: r.terminal, people: 1, bags: r.bags, landedAt: null, sharedNumber: false, phone: null },
    booker: null, rated: false, messages: [],
  };
  later(1500, 'say', 'Hi! I have one cabin bag. Meet at the pickup point?');
}

async function addRiders(t: Trip) {
  const options: { dest: string; plan: Plan }[] = [];
  for (const a of AREAS) {
    const plan = await planShared(t.origin, t.dest, a);
    if (plan.detourMin <= RULES.maxDetourMin && plan.total < plan.soloA + plan.soloB) options.push({ dest: a.id, plan });
  }
  options.sort((x, y) => x.plan.detourMin - y.plan.detourMin);
  if (t.people + 1 > RULES.maxPeople || !options.length) return;
  s.riders = SAMPLES.filter((x) => !s.blocked.includes(x.id) && (!t.womenOnly || x.gender === 'woman')).map((x, i) => ({
    id: x.id, name: x.name, gender: x.gender, at: outAt(t.origin, t.terminal, t.readyAt) + x.offset * MIN, terminal: t.terminal ? ['T1', 'T3', 'T1'][SAMPLES.indexOf(x)] : null, bags: Math.min(1, RULES.maxBags - t.bags),
    flight: t.flight ? `AI${681 + i}` : null, state: 'new', ...options[Math.min(i * 2, options.length - 1)],
  }));
}

function card(r: Sample): Rider {
  const p = r.plan;
  return {
    tripId: r.id, requestId: null, state: r.state, name: r.name, gender: r.gender, sample: true, rating: null, rides: 0,
    dest: place(r.dest).name, terminal: r.terminal, around: Math.round(r.at / (15 * MIN)) * 15 * MIN, people: 1, bags: r.bags,
    meFirst: p.first === 'a', detourMin: p.detourMin, share: splitPlan(p).a, solo: p.soloA,
  };
}
const endRide = () => { s.ride = null; s.todo = []; if (s.trip) s.trip.status = 'open'; };

async function handle(method: string, path: string, b: any): Promise<unknown> {
  const what = path.split('/').pop()!;
  if (path === '/places') return { origins: ORIGINS, areas: AREAS, countries: COUNTRIES, demo: true };
  if (path === '/me' && method === 'DELETE') { s = fresh(); return { ok: true }; }
  if (path === '/me' && method === 'PUT') {
    need(String(b.name).trim().length >= 2 && b.gender && b.adult, 'Fill in all three.');
    s.user = { ...s.user, name: String(b.name).trim().slice(0, 40), gender: b.gender };
    return { user: s.user };
  }
  if (path === '/me') return { user: s.user, trip: s.trip, matchId: s.ride?.id ?? null, rides: s.rides };

  if (path === '/trips') {
    const origin = ORIGINS.find((o) => o.id === b.origin)!;
    const flight = String(b.flight || '').toUpperCase().replace(/\s/g, '');
    need(origin.kind !== 'airport' || /^[A-Z0-9]{2}\d{1,4}$/.test(flight), 'Enter a flight number like 6E 6701.');
    need(!origin.terminals || terminal(origin, b.terminal), 'Choose your terminal.');
    const t: Trip = {
      id: `trip-${s.n++}`, origin: origin as Trip['origin'], dest: place(b.dest), flight: flight || null, terminal: origin.terminals ? b.terminal : null, readyAt: b.readyAt,
      people: b.people, bags: b.bags, womenOnly: !!b.womenOnly, status: 'open',
    };
    s.riders = [];
    await addRiders(t);
    s.trip = t;
    return { trip: t };
  }
  if (path.startsWith('/trips/')) {
    if (method === 'PUT') {
      const t = s.trip!, by = b.readyAt - t.readyAt;
      need(!s.ride || (s.ride.status === 'active' && !s.ride.me.landedAt), 'You can’t change the time once you’ve arrived.');
      t.readyAt = b.readyAt;
      if (s.ride) {
        s.ride.me.readyAt += by;
        say(true, `My time has changed. I’ll be out around ${clock(s.ride.me.readyAt)}.`);
        later(2000, 'say', 'Sounds good, see you there.');
      } else s.riders.forEach((x) => { x.at += by; });
      return { trip: t };
    }
    if (method === 'DELETE') { s.trip = null; s.riders = []; s.todo = []; return { ok: true }; }
    if (what === 'matches') return { riders: s.ride ? [] : s.riders.map(card).sort((x, y) => x.detourMin - y.detourMin), matchId: s.ride?.id ?? null };
    const r = s.riders.find((x) => x.id === b.tripId);
    need(r && r.state === 'new' && !s.ride, 'This rider is no longer available.');
    r!.state = 'asked';
    later(2500, 'accept', r!.id);
    return { ok: true };
  }

  const r = s.ride;
  if (!r || !path.startsWith(`/matches/${r.id}`)) throw new Error('This ride has ended.');
  if (what === 'messages') { say(true, String(b.body).slice(0, 500)); later(2000, 'say', 'Sounds good, see you there.'); }
  if (what === 'landed') { r.me.landedAt ??= Date.now(); later(3000, 'land'); }
  if (what === 'number') { r.me.sharedNumber = true; later(2000, 'number'); }
  if (what === 'book') r.booker = 'me';
  if (what === 'unbook') r.booker = null;
  if (what === 'finish') {
    r.status = 'done';
    s.rides.unshift({ id: r.id, from: r.origin.name, to: r.me.dest.name, at: r.me.readyAt, with: r.them.name, share: r.estShare, saved: r.solo - r.estShare });
    s.trip = null;
  }
  if (what === 'rate') r.rated = true;
  if (what === 'leave' || what === 'report') {
    const id = s.riders.find((x) => x.name === r.them.name)?.id;
    if (what === 'report' && id) s.blocked.push(id);
    s.riders = s.riders.filter((x) => x.id !== id);
    endRide();
    return { ok: true };
  }
  return r;
}

export async function demoApi(method: string, path: string, body?: object): Promise<any> {
  catchUp();
  // A rated ride leaves the screen the next time the app asks where it stands.
  if (path === '/me' && method === 'GET' && s.ride?.rated) s.ride = null;
  try {
    return JSON.parse(JSON.stringify(await handle(method, path, body ?? {})));
  } finally {
    save();
  }
}
export const demoSkip = () => { if (s.ride?.status === 'done') { s.ride = null; save(); } };
