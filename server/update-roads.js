// Looks up the road distance, time and toll gates between all places, and saves
// them in roads.js. Run `npm run roads` after changing places.js. It sends only
// the positions in that file, to OSRM_URL or OSRM's public demo server.
import { writeFileSync } from 'node:fs';
import { AREAS, ORIGINS, TOLLS } from './places.js';

const base = process.env.OSRM_URL || 'https://router.project-osrm.org';
const at = (p) => `${p.lng},${p.lat}`;
const all = [...ORIGINS, ...AREAS];
const gates = TOLLS.flatMap((t) => t.gates.map(([lng, lat]) => ({ id: t.id, lng, lat })));
const r = await fetch(`${base}/table/v1/driving/${[...all, ...gates].map(at).join(';')}?annotations=distance,duration`, { signal: AbortSignal.timeout(60_000) });
const { code, distances, durations } = await r.json();
if (code !== 'Ok') throw new Error(`The map service answered ${r.status} ${code}`);
const rows = [];
let missing = 0;
all.forEach((from, i) => AREAS.forEach((to) => {
  const j = all.indexOf(to);
  if (i === j) return;
  if (distances[i][j] == null) { missing++; return; }
  // A toll is on the way if going through one of its gates adds no time.
  const tolls = TOLLS.filter((t) => gates.some((g, k) => g.id === t.id && durations[i][all.length + k] + durations[all.length + k][j] - durations[i][j] < 15));
  rows.push(`  '${at(from)};${at(to)}': [${(distances[i][j] / 1000).toFixed(1)}, ${(durations[i][j] / 60).toFixed(1)}${tolls.map((t) => `, '${t.id}'`).join('')}],`);
}));
writeFileSync(new URL('./roads.js', import.meta.url), `// Made by \`npm run roads\`. From a place to an area: road km, minutes without traffic, and tolls passed.
// Map data from OpenStreetMap contributors (openstreetmap.org/copyright).
/** @type {Record<string, any[]>} */
export const ROADS = {\n${rows.join('\n')}\n};\n`);
console.log(`Saved ${rows.length} routes${missing ? `, ${missing} not found` : ''}.`);
