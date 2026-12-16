// The two ideas that make the app work: matching by detour, and a fair split.
import { TOLLS } from './places.js';
import { ROADS } from './roads.js';

export const RULES = {
  maxDetourMin: 15, // nobody's trip gets longer than this
  maxWaitMin: 30, // how far apart two arrivals may be
  maxPeople: 4, // seats in one cab
  maxBags: 4,
  fareBase: 100, // rough cab fare: base + perKm
  farePerKm: 20,
  traffic: 1.35, // a guess: map times assume empty roads
};

const rad = (d) => (d * Math.PI) / 180;

export function straightKm(a, b) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const cache = new Map();

// Road distance and time, from roads.js. A place that isn't in there yet is
// looked up when OSRM_URL is set, and otherwise estimated from its distance.
export async function leg(a, b) {
  const road = ROADS[`${a.lng},${a.lat};${b.lng},${b.lat}`];
  if (road) return { km: road[0], min: road[1] * RULES.traffic, tolls: TOLLS.filter((t) => road.includes(t.id)) };
  const base = process.env.OSRM_URL;
  const est = { km: straightKm(a, b) * 1.2, min: ((straightKm(a, b) * 1.2) / 42) * 60, tolls: [] };
  if (!base || est.km < 0.05) return est;
  const key = `${a.lng},${a.lat};${b.lng},${b.lat}`;
  if (cache.has(key)) return cache.get(key);
  try {
    const r = await fetch(`${base}/route/v1/driving/${key}?overview=false`, { signal: AbortSignal.timeout(4000) });
    const { routes } = await r.json();
    const out = { km: routes[0].distance / 1000, min: (routes[0].duration / 60) * RULES.traffic, tolls: [] };
    cache.set(key, out);
    return out;
  } catch {
    return est;
  }
}

export const fareFor = (km) => Math.round((RULES.fareBase + RULES.farePerKm * km) / 10) * 10;

// Tries both drop orders and keeps the one with the smaller detour.
// The first person dropped travels their normal route, so only the last one is delayed.
export async function planShared(from, a, b) {
  const [oa, ob, ab, ba] = await Promise.all([leg(from, a), leg(from, b), leg(a, b), leg(b, a)]);
  const aFirst = { first: 'a', detour: oa.min + ab.min - ob.min, km: oa.km + ab.km, min: oa.min + ab.min, shared: oa.tolls, rest: ab.tolls };
  const bFirst = { first: 'b', detour: ob.min + ba.min - oa.min, km: ob.km + ba.km, min: ob.min + ba.min, shared: ob.tolls, rest: ba.tolls };
  const best = aFirst.detour <= bFirst.detour ? aFirst : bFirst;
  const fee = from.fee ? [{ name: 'airport fee', price: from.fee, who: 'both' }] : [];
  const toll = (who) => (t) => ({ name: t.name, price: t.price, who });
  // Tolls passed before the first drop are for both. After that, only one person is in the cab.
  const extras = [...fee, ...best.shared.map(toll('both')), ...best.rest.map(toll(best.first === 'a' ? 'b' : 'a'))];
  const sum = (list) => list.reduce((n, x) => n + x.price, 0);
  return {
    first: best.first,
    detourMin: Math.max(0, Math.round(best.detour)),
    km: best.km,
    min: Math.round(best.min),
    total: fareFor(best.km) + sum(extras),
    soloA: fareFor(oa.km) + sum(fee) + sum(oa.tolls),
    soloB: fareFor(ob.km) + sum(fee) + sum(ob.tolls),
    kmA: oa.km,
    kmB: ob.km,
    extras,
  };
}

// Shared tolls and the airport fee are halved, and a toll only one person passes
// is theirs. The rest goes by what each would have paid alone for the distance.
// Whole rupees, and the two shares always add up to the total.
/** @param {{ price: number, who: string }[]} [extras] */
export function split(total, aloneA, aloneB, extras = []) {
  const all = extras.reduce((n, x) => n + x.price, 0);
  const own = extras.reduce((n, x) => n + (x.who === 'both' ? x.price / 2 : x.who === 'a' ? x.price : 0), 0);
  const part = aloneA / (aloneA + aloneB);
  const a = Math.round(total > all ? own + (total - all) * part : (total * own) / (all || 1));
  return { a, b: total - a };
}
export const splitPlan = (p, total = p.total) => split(total, fareFor(p.kmA), fareFor(p.kmB), p.extras);
