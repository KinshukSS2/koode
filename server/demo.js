// Sample riders, so one person can try the whole app alone. Only used with
// `npm run demo`, and every sample rider is labelled "Sample" in the app.
import { randomUUID } from 'node:crypto';
import { AREAS, origin, outAt, terminal } from './places.js';

const MIN = 60_000;
const RIDERS = [
  { id: 'sample-1', name: 'Anjali', gender: 'woman' },
  { id: 'sample-2', name: 'Rahul', gender: 'man' },
  { id: 'sample-3', name: 'Meera', gender: 'woman' },
];

export function createDemo({ db, plan, worthIt, compatible, acceptRequest, userById }) {
  const timers = new Set();
  const later = (ms, fn) => {
    const t = setTimeout(async () => {
      timers.delete(t);
      try {
        await fn();
      } catch {
        // The person left or cancelled in the meantime.
      }
    }, ms);
    timers.add(t);
  };
  for (const r of RIDERS) {
    db.run('INSERT OR IGNORE INTO users (id, phone, name, gender, sample, created) VALUES (?, NULL, ?, ?, 1, ?)', r.id, r.name, r.gender, Date.now());
  }
  const sampleIn = (m) => [m.user_a, m.user_b].find((id) => userById(id).sample);
  const sideOf = (m, id) => (m.user_a === id ? 'a' : 'b');
  const say = (m, id, body) => {
    const now = db.get('SELECT status FROM matches WHERE id = ?', m.id);
    if (now.status === 'active') db.run('INSERT INTO messages (match, user, body, at) VALUES (?, ?, ?, ?)', m.id, id, body, Date.now());
  };

  return {
    async addRidersFor(trip) {
      const options = [];
      for (const dest of AREAS) {
        const t = { ...trip, id: 'x', user: 'sample-1', dest: dest.id, people: 1, bags: 1, women_only: 0 };
        if (!compatible(trip, t)) continue;
        const p = await plan(trip, t);
        if (worthIt(p)) options.push({ dest: dest.id, detour: p.detourMin });
      }
      options.sort((a, b) => a.detour - b.detour);
      const from = origin(trip.origin);
      const ready = outAt(from, trip.terminal, trip.ready_at);
      const offsets = [10, -15, 20];
      RIDERS.forEach((r, i) => {
        const pick = options[Math.min(i * 2, options.length - 1)];
        if (!pick) return;
        const at = from.terminals ? ['T1', 'T3', 'T1'][i] : null;
        db.run(`INSERT INTO trips VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, 'open', ?, ?, ?)`,
          randomUUID(), r.id, trip.origin, pick.dest, trip.flight ? `AI${681 + i}` : null,
          ready + offsets[i] * MIN - (terminal(from, at)?.exitMin ?? 0) * MIN, trip.id, Date.now(), at);
      });
    },
    // Sample riders are delayed along with the person trying the app.
    onTimeChange(trip, by) {
      db.run(`UPDATE trips SET ready_at = ready_at + ? WHERE sample_for = ? AND status = 'open'`, by, trip.id);
    },
    onAsk(requestId, toTrip) {
      if (!toTrip.sample_for) return;
      later(2000, async () => {
        const { matchId } = await acceptRequest({ id: toTrip.user }, requestId);
        const m = db.get('SELECT * FROM matches WHERE id = ?', matchId);
        later(1500, () => say(m, toTrip.user, 'Hi! I have one cabin bag. Meet at the pickup point?'));
      });
    },
    onMessage(m, from) {
      const s = sampleIn(m);
      if (s && s !== from) later(2000, () => say(m, s, 'Sounds good, see you there.'));
    },
    onLanded(m, from) {
      const s = sampleIn(m);
      if (s && s !== from) later(3000, () => db.run(`UPDATE matches SET landed_${sideOf(m, s)} = ? WHERE id = ?`, Date.now(), m.id));
    },
    onNumber(m, from) {
      const s = sampleIn(m);
      if (s && s !== from) later(2000, () => db.run(`UPDATE matches SET num_${sideOf(m, s)} = 1 WHERE id = ?`, m.id));
    },
    stop() {
      for (const t of timers) clearTimeout(t);
    },
  };
}
