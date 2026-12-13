import http from 'node:http';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { openDb } from './db.js';
import { AREAS, COUNTRIES, ORIGINS, area, meetAt, origin, outAt, terminal } from './places.js';
import { RULES, fareFor, planShared, split, splitPlan } from './logic.js';
import { sendOtp as defaultSendOtp } from './sms.js';
import { sendPush as defaultSendPush } from './push.js';
import { createDemo } from './demo.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

class Fail extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const need = (ok, status, message) => {
  if (!ok) throw new Fail(status, message);
};
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const keralaTime = (ms) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', minute: '2-digit' });

// Turns what someone typed into a full number like +919876543210. A number
// typed with + or 00 says its own country, otherwise the chosen one is used.
function fullNumber({ phone, country = '91' }) {
  const typed = String(phone || '').trim();
  const own = /^(\+|00)/.test(typed);
  let d = typed.replace(/\D/g, '').replace(/^0+/, '');
  const c = COUNTRIES.find((x) => (own ? d.startsWith(x.code) : x.code === String(country)));
  need(c, 400, 'We can’t send codes to that country yet.');
  if (own || (d.length > c.max && d.startsWith(c.code))) d = d.slice(c.code.length).replace(/^0+/, '');
  const ok = d.length >= c.min && d.length <= c.max && (c.code !== '91' || /^[6-9]/.test(d));
  need(ok, 400, c.code === '91' ? 'Enter a 10-digit Indian mobile number.' : `Check the number. It doesn’t look right for ${c.name}.`);
  return `+${c.code}${d}`;
}
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function createApp({ file = ':memory:', demo = false, sendOtp = defaultSendOtp, sendPush = defaultSendPush } = {}) {
  const db = openDb(file);
  const otpKey = randomBytes(32);
  const otpHash = (phone, code) => createHmac('sha256', otpKey).update(`${phone}:${code}`).digest('hex');
  const routes = [];
  const on = (method, path, fn, open = false) =>
    routes.push({ method, fn, open, re: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[\\w-]+)')}$`) });

  // ---------- helpers ----------
  const userById = (id) => db.get('SELECT * FROM users WHERE id = ?', id);
  const ratingOf = (id) => {
    const r = db.get('SELECT AVG(stars) avg, COUNT(*) n FROM ratings WHERE about = ?', id);
    return { rating: r.n ? Math.round(r.avg * 10) / 10 : null, rides: r.n };
  };
  const me = (u) => ({ id: u.id, phone: u.phone, name: u.name, gender: u.gender, ...ratingOf(u.id) });
  const firstName = (u) => (u.name || 'Rider').split(' ')[0];
  const blocked = (x, y) => !!db.get('SELECT 1 FROM blocks WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', x, y, y, x);

  const currentTrip = (userId) =>
    db.get(
      `SELECT * FROM trips WHERE user = ? AND status IN ('open','matched') AND ready_at > ? ORDER BY created DESC LIMIT 1`,
      userId, Date.now() - 12 * HOUR,
    );
  const matchForTrip = (tripId) =>
    db.get(`SELECT * FROM matches WHERE (trip_a = ? OR trip_b = ?) AND status = 'active' LIMIT 1`, tripId, tripId);
  const tripOut = (t) => ({
    id: t.id, origin: origin(t.origin), dest: area(t.dest), flight: t.flight, terminal: t.terminal, readyAt: t.ready_at,
    people: t.people, bags: t.bags, womenOnly: !!t.women_only, status: t.status,
  });
  const myTrip = (u, id) => {
    const t = db.get('SELECT * FROM trips WHERE id = ? AND user = ?', id, u.id);
    need(t, 404, 'Trip not found.');
    return t;
  };

  const out = (t) => outAt(origin(t.origin), t.terminal, t.ready_at);

  // Can these two trips share a cab at all? (Cheap checks before any routing.)
  function compatible(a, b) {
    if (a.user === b.user || a.origin !== b.origin) return false;
    if (a.status !== 'open' || b.status !== 'open') return false;
    if (a.sample_for && a.sample_for !== b.id) return false;
    if (b.sample_for && b.sample_for !== a.id) return false;
    if (Math.abs(out(a) - out(b)) > RULES.maxWaitMin * MIN) return false;
    if (Math.max(out(a), out(b)) < Date.now() - HOUR) return false;
    if (a.people + b.people > RULES.maxPeople || a.bags + b.bags > RULES.maxBags) return false;
    const [ua, ub] = [userById(a.user), userById(b.user)];
    if (a.women_only && ub.gender !== 'woman') return false;
    if (b.women_only && ua.gender !== 'woman') return false;
    return !blocked(a.user, b.user);
  }

  const plan = (a, b) => planShared(origin(a.origin), area(a.dest), area(b.dest));
  const worthIt = (p) => p.detourMin <= RULES.maxDetourMin && p.total < p.soloA + p.soloB;

  // What one rider may see about another before both agree: no phone, no flight
  // number, no surname, and the arrival time only to the nearest 15 minutes.
  function card(mine, other, p) {
    const u = userById(other.user);
    const est = splitPlan(p);
    return {
      tripId: other.id, name: firstName(u), gender: u.gender, sample: !!u.sample, ...ratingOf(u.id),
      dest: area(other.dest).name, terminal: other.terminal, around: Math.round(out(other) / (15 * MIN)) * 15 * MIN,
      people: other.people, bags: other.bags,
      meFirst: p.first === 'a', detourMin: p.detourMin, share: est.a, solo: p.soloA,
    };
  }

  function myMatch(u, id) {
    const m = db.get('SELECT * FROM matches WHERE id = ? AND (user_a = ? OR user_b = ?)', id, u.id, u.id);
    need(m, 404, 'Ride not found.');
    const side = m.user_a === u.id ? 'a' : 'b';
    return { m, side, other: side === 'a' ? 'b' : 'a' };
  }
  const live = (m) => need(m.status === 'active', 409, 'This ride has ended.');

  const extrasOf = (m) => JSON.parse(m.extras || '[]');
  // Rides from before distances were saved are split by the price alone.
  const sharesOf = (m) => (m.km ? splitPlan({ total: m.est_total, kmA: m.km_a, kmB: m.km_b, extras: extrasOf(m) }) : split(m.est_total, m.solo_a, m.solo_b));

  function matchOut(u, id) {
    const { m, side, other } = myMatch(u, id);
    const ou = userById(m[`user_${other}`]);
    const [mt, ot] = [side, other].map((s) => db.get('SELECT * FROM trips WHERE id = ?', m[`trip_${s}`]));
    const est = sharesOf(m);
    const [mine, theirs] = [side, other].map((s) => (m.km ? fareFor(m[`km_${s}`]) : m[`solo_${s}`]));
    const open = m.status === 'active';
    const swapped = m.num_a && m.num_b;
    return {
      id: m.id, status: m.status, origin: origin(mt.origin), meet: meetAt(origin(mt.origin), mt.terminal, ot.terminal), detourMin: m.detour, rideMin: m.min,
      meFirst: m.first === side, estTotal: m.est_total, estShare: est[side], solo: m[`solo_${side}`], part: mine / (mine + theirs),
      extras: extrasOf(m).map((x) => ({ ...x, who: x.who === 'both' ? 'both' : x.who === side ? 'me' : 'them' })),
      km: m.km ? { me: m[`km_${side}`], them: m[`km_${other}`] } : null,
      me: { dest: area(mt.dest), readyAt: out(mt), landedAt: m[`landed_${side}`], sharedNumber: !!m[`num_${side}`] },
      them: {
        name: firstName(ou), gender: ou.gender, sample: !!ou.sample, ...ratingOf(ou.id), dest: area(ot.dest),
        readyAt: out(ot), terminal: ot.terminal, flight: open ? ot.flight : null, people: ot.people, bags: ot.bags,
        landedAt: m[`landed_${other}`], sharedNumber: !!m[`num_${other}`],
        phone: open && swapped ? (ou.sample ? 'Sample rider' : ou.phone) : null,
      },
      booker: m.booker ? (m.booker === u.id ? 'me' : 'them') : null,
      rated: !!db.get('SELECT 1 FROM ratings WHERE match = ? AND by = ?', m.id, u.id),
      messages: db
        .all('SELECT id, user, body, at FROM messages WHERE match = ? ORDER BY id DESC LIMIT 200', m.id)
        .reverse()
        .map((x) => ({ id: x.id, mine: x.user === u.id, body: x.body, at: x.at })),
    };
  }

  // A notification for someone whose app may be closed. Never holds up or fails the request.
  function tell(userId, title, body) {
    const tokens = db.all('SELECT DISTINCT push FROM sessions WHERE user = ? AND push IS NOT NULL AND expires > ?', userId, Date.now()).map((x) => x.push);
    if (!tokens.length) return;
    sendPush(tokens, { title, body })
      .then((dead) => dead?.forEach((t) => db.run('UPDATE sessions SET push = NULL WHERE push = ?', t)))
      .catch((e) => console.error('Notification failed:', e.message));
  }

  // ---------- login ----------
  on('GET', '/places', () => ({ origins: ORIGINS, areas: AREAS, countries: COUNTRIES, demo }), true);

  on('POST', '/auth/request', async ({ body, ip }) => {
    const phone = fullNumber(body);
    const now = Date.now();
    db.run('DELETE FROM otp_log WHERE at < ?', now - 10 * MIN);
    const used = (key) => db.get('SELECT COUNT(*) n FROM otp_log WHERE key = ?', key).n;
    need(used(`p:${phone}`) < 3 && used(`i:${ip}`) < 15, 429, 'Too many codes requested. Try again in 10 minutes.');
    for (const key of [`p:${phone}`, `i:${ip}`]) db.run('INSERT INTO otp_log VALUES (?, ?)', key, now);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    db.run('INSERT OR REPLACE INTO otps VALUES (?, ?, ?, 0)', phone, otpHash(phone, code), now + 5 * MIN);
    await sendOtp(phone, code);
    return { ok: true };
  }, true);

  on('POST', '/auth/verify', ({ body }) => {
    const phone = fullNumber(body);
    const row = db.get('SELECT * FROM otps WHERE phone = ?', phone);
    need(row && row.expires > Date.now() && row.tries < 5, 400, 'That code has expired. Ask for a new one.');
    db.run('UPDATE otps SET tries = tries + 1 WHERE phone = ?', phone);
    const good = timingSafeEqual(Buffer.from(row.hash), Buffer.from(otpHash(phone, String(body.code || ''))));
    need(good, 400, 'That code is not right.');
    db.run('DELETE FROM otps WHERE phone = ?', phone);
    let u = db.get('SELECT * FROM users WHERE phone = ?', phone);
    if (!u) {
      db.run('INSERT INTO users (id, phone, created) VALUES (?, ?, ?)', randomUUID(), phone, Date.now());
      u = db.get('SELECT * FROM users WHERE phone = ?', phone);
    }
    const token = randomBytes(32).toString('base64url');
    db.run('INSERT INTO sessions (hash, user, expires) VALUES (?, ?, ?)', sha(token), u.id, Date.now() + 30 * DAY);
    return { token, user: me(u) };
  }, true);

  on('POST', '/auth/logout', ({ tokenHash }) => {
    db.run('DELETE FROM sessions WHERE hash = ?', tokenHash);
    return { ok: true };
  });

  // Where to send this phone's notifications. Logging out forgets it.
  on('POST', '/push', ({ tokenHash, body }) => {
    const token = String(body.token || '');
    need(/^Expo(nent)?PushToken\[[\w-]{10,80}\]$/.test(token), 400, 'That isn’t a notification token.');
    db.tx(() => {
      db.run('UPDATE sessions SET push = NULL WHERE push = ?', token);
      db.run('UPDATE sessions SET push = ? WHERE hash = ?', token, tokenHash);
    });
    return { ok: true };
  });

  // ---------- profile ----------
  on('GET', '/me', ({ u }) => {
    const trip = currentTrip(u.id);
    const match = trip && matchForTrip(trip.id);
    // A finished ride stays on screen until it has been rated.
    const toRate = db.get(
      `SELECT id FROM matches WHERE status = 'done' AND (user_a = ? OR user_b = ?)
       AND trip_a IN (SELECT id FROM trips WHERE ready_at > ?) AND id NOT IN (SELECT match FROM ratings WHERE by = ?)
       AND NOT EXISTS (SELECT 1 FROM blocks WHERE (a = user_a AND b = user_b) OR (a = user_b AND b = user_a)) ORDER BY created DESC LIMIT 1`,
      u.id, u.id, Date.now() - 2 * DAY, u.id);
    const rides = db.all(`SELECT * FROM matches WHERE status = 'done' AND (user_a = ? OR user_b = ?) ORDER BY created DESC LIMIT 50`, u.id, u.id)
      .map((m) => {
        const s = m.user_a === u.id ? 'a' : 'b';
        const t = db.get('SELECT * FROM trips WHERE id = ?', m[`trip_${s}`]);
        const who = userById(m[`user_${s === 'a' ? 'b' : 'a'}`]);
        const cost = sharesOf(m)[s];
        return { id: m.id, from: origin(t.origin).name, to: area(t.dest).name, at: t.ready_at, with: firstName(who),
          share: cost, saved: Math.max(0, m[`solo_${s}`] - cost) };
      });
    return { user: me(u), trip: trip ? tripOut(trip) : null, matchId: match?.id ?? (trip ? null : toRate?.id) ?? null, rides };
  });

  on('PUT', '/me', ({ u, body }) => {
    const name = String(body.name || '').trim().replace(/\s+/g, ' ');
    need(name.length >= 2 && name.length <= 40, 400, 'Enter your name.');
    need(['woman', 'man', 'other'].includes(body.gender), 400, 'Choose one option.');
    need(body.adult === true || u.name, 400, 'You must be 18 or older to use Koode.');
    // Women-only matching depends on this, so it can't be switched later.
    need(!u.gender || u.gender === body.gender, 400, 'This can’t be changed after sign-up.');
    db.run('UPDATE users SET name = ?, gender = ? WHERE id = ?', name, body.gender, u.id);
    return { user: me(userById(u.id)) };
  });

  on('DELETE', '/me', ({ u }) => {
    db.tx(() => {
      for (const m of db.all(`SELECT * FROM matches WHERE (user_a = ? OR user_b = ?) AND status = 'active'`, u.id, u.id)) {
        stopMatch(m);
        tell(m.user_a === u.id ? m.user_b : m.user_a, 'Your match has ended', 'Open Koode to see what’s next.');
      }
      db.run(`UPDATE trips SET status = 'cancelled', flight = NULL WHERE user = ?`, u.id);
      db.run('DELETE FROM sessions WHERE user = ?', u.id);
      db.run('DELETE FROM messages WHERE user = ?', u.id);
      db.run('UPDATE users SET phone = NULL, name = NULL WHERE id = ?', u.id);
    });
    return { ok: true };
  });

  // ---------- trips ----------
  on('POST', '/trips', async ({ u, body }) => {
    need(u.name, 403, 'Finish your profile first.');
    const from = origin(body.origin);
    need(from, 400, 'Choose where you’re starting.');
    need(area(body.dest), 400, 'Choose where you’re going.');
    const flight = String(body.flight || '').toUpperCase().replace(/\s/g, '');
    need(from.kind !== 'airport' || /^[A-Z0-9]{2}\d{1,4}$/.test(flight), 400, 'Enter a flight number like 6E 6701.');
    need(!from.terminals || terminal(from, body.terminal), 400, 'Choose your terminal.');
    need(isInt(body.readyAt, Date.now() - HOUR, Date.now() + 60 * DAY), 400, 'Choose a time that hasn’t passed.');
    need(isInt(body.people, 1, 3) && isInt(body.bags, 0, 4), 400, 'Check the number of people and bags.');
    need(!body.womenOnly || u.gender === 'woman', 400, 'Women-only matching is for women.');
    const id = randomUUID();
    db.tx(() => {
      need(!currentTrip(u.id), 409, 'You already have a trip. Cancel it first.');
      db.run(`INSERT INTO trips VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, ?, ?)`,
        id, u.id, from.id, body.dest, from.kind === 'airport' ? flight : null, body.readyAt,
        body.people, body.bags, body.womenOnly ? 1 : 0, Date.now(), from.terminals ? body.terminal : null);
    });
    const trip = db.get('SELECT * FROM trips WHERE id = ?', id);
    await bots?.addRidersFor(trip);
    return { trip: tripOut(trip) };
  });

  // A delayed or early flight. A match stays in place, and the other rider is told.
  on('PUT', '/trips/:id', ({ u, params, body }) => {
    const t = myTrip(u, params.id);
    need(t.status === 'open' || t.status === 'matched', 409, 'This trip is over.');
    need(isInt(body.readyAt, Date.now() - HOUR, Date.now() + 60 * DAY), 400, 'Choose a time that hasn’t passed.');
    const m = matchForTrip(t.id);
    const side = m?.user_a === u.id ? 'a' : 'b';
    need(!m?.[`landed_${side}`], 409, 'You can’t change the time once you’ve arrived.');
    const by = body.readyAt - t.ready_at;
    if (!by) return { trip: tripOut(t) };
    const now = { ...t, ready_at: body.readyAt };
    db.tx(() => {
      db.run('UPDATE trips SET ready_at = ? WHERE id = ?', now.ready_at, t.id);
      if (m) {
        const text = `My time has changed. I’ll be ${origin(t.origin).kind === 'airport' ? 'out' : 'there'} around ${keralaTime(out(now))}.`;
        db.run('INSERT INTO messages (match, user, body, at) VALUES (?, ?, ?, ?)', m.id, u.id, text, Date.now());
        return;
      }
      bots?.onTimeChange(t, by);
      // Drop requests that no longer fit. Deleting them lets the two ask again if the times line up later.
      for (const r of db.all(`SELECT * FROM requests WHERE status = 'pending' AND (from_trip = ? OR to_trip = ?)`, t.id, t.id)) {
        const other = db.get('SELECT * FROM trips WHERE id = ?', r.from_trip === t.id ? r.to_trip : r.from_trip);
        if (!compatible(now, other)) db.run('DELETE FROM requests WHERE id = ?', r.id);
      }
    });
    if (m) {
      tell(m[`user_${side === 'a' ? 'b' : 'a'}`], `${firstName(u)}’s time has changed`, `Now around ${keralaTime(out(now))}.`);
      bots?.onMessage(m, u.id);
    }
    return { trip: tripOut(now) };
  });

  on('DELETE', '/trips/:id', ({ u, params }) => {
    const t = myTrip(u, params.id);
    need(t.status === 'open', 409, 'Leave your current match first.');
    db.run(`UPDATE trips SET status = 'cancelled' WHERE id = ? OR sample_for = ?`, t.id, t.id);
    db.run(`UPDATE requests SET status = 'cancelled' WHERE status = 'pending' AND (from_trip = ? OR to_trip = ?)`, t.id, t.id);
    return { ok: true };
  });

  on('GET', '/trips/:id/matches', async ({ u, params }) => {
    const mine = myTrip(u, params.id);
    if (mine.status !== 'open') return { riders: [], matchId: matchForTrip(mine.id)?.id ?? null };
    const near = db.all(
      `SELECT * FROM trips WHERE status = 'open' AND origin = ? AND user != ? AND ready_at BETWEEN ? AND ? LIMIT 200`,
      mine.origin, u.id, mine.ready_at - RULES.maxWaitMin * MIN - HOUR, mine.ready_at + RULES.maxWaitMin * MIN + HOUR);
    const asks = new Map();
    for (const r of db.all(`SELECT * FROM requests WHERE from_trip = ? OR to_trip = ?`, mine.id, mine.id)) {
      const out = r.from_trip === mine.id;
      const key = out ? r.to_trip : r.from_trip;
      const state = r.status === 'pending' ? (out ? 'asked' : 'askedYou') : 'closed';
      if (asks.get(key)?.state !== 'askedYou') asks.set(key, { id: r.id, state });
    }
    const riders = [];
    for (const other of near) {
      const ask = asks.get(other.id);
      if (ask?.state === 'closed' || !compatible(mine, other)) continue;
      const p = await plan(mine, other);
      if (worthIt(p)) riders.push({ ...card(mine, other, p), requestId: ask?.id ?? null, state: ask?.state ?? 'new' });
    }
    const rank = { askedYou: 0, asked: 1, new: 2 };
    riders.sort((x, y) => rank[x.state] - rank[y.state] || x.detourMin - y.detourMin || x.share - y.share);
    return { riders: riders.slice(0, 30), matchId: null };
  });

  on('POST', '/trips/:id/ask', async ({ u, params, body }) => {
    const mine = myTrip(u, params.id);
    const other = db.get('SELECT * FROM trips WHERE id = ?', String(body.tripId || ''));
    need(other && compatible(mine, other) && worthIt(await plan(mine, other)), 409, 'This rider is no longer available.');
    const back = db.get(`SELECT 1 FROM requests WHERE from_trip = ? AND to_trip = ? AND status = 'pending'`, other.id, mine.id);
    need(!back, 409, 'They already asked you. Accept their request.');
    const waiting = db.get(`SELECT COUNT(*) n FROM requests WHERE from_trip = ? AND status = 'pending'`, mine.id).n;
    need(waiting < 5, 429, 'You can ask up to 5 riders at a time.');
    const id = randomUUID();
    const r = db.run(`INSERT OR IGNORE INTO requests VALUES (?, ?, ?, 'pending', ?)`, id, mine.id, other.id, Date.now());
    need(r.changes, 409, 'You already asked this rider.');
    bots?.onAsk(id, other);
    tell(other.user, `${firstName(u)} wants to share a cab`, 'Open Koode to accept or decline.');
    return { ok: true };
  });

  async function acceptRequest(u, requestId) {
    const r = db.get(`SELECT * FROM requests WHERE id = ? AND status = 'pending'`, requestId);
    const b = r && db.get('SELECT * FROM trips WHERE id = ? AND user = ?', r.to_trip, u.id);
    need(b, 404, 'This request is no longer open.');
    const a = db.get('SELECT * FROM trips WHERE id = ?', r.from_trip);
    const p = await plan(a, b);
    const id = randomUUID();
    db.tx(() => {
      // Re-read inside the transaction, so two people can't accept the same rider.
      const [ta, tb] = [a.id, b.id].map((x) => db.get('SELECT * FROM trips WHERE id = ?', x));
      const still = db.get('SELECT status FROM requests WHERE id = ?', r.id).status === 'pending';
      need(still && compatible(ta, tb) && worthIt(p), 409, 'This rider is no longer available.');
      db.run(`UPDATE trips SET status = 'matched' WHERE id IN (?, ?)`, a.id, b.id);
      db.run(`UPDATE requests SET status = 'accepted' WHERE id = ?`, r.id);
      db.run(`UPDATE requests SET status = 'cancelled' WHERE status = 'pending' AND (from_trip IN (?, ?) OR to_trip IN (?, ?))`,
        a.id, b.id, a.id, b.id);
      db.run(
        `INSERT INTO matches (id, trip_a, trip_b, user_a, user_b, first, detour, min, est_total, solo_a, solo_b, km, km_a, km_b, extras, status, created)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
        id, a.id, b.id, a.user, b.user, p.first, p.detourMin, p.min, p.total, p.soloA, p.soloB, p.km, p.kmA, p.kmB, JSON.stringify(p.extras), Date.now());
    });
    tell(a.user, `${firstName(userById(b.user))} said yes`, 'You have a match. Say hi and agree where to meet.');
    return { matchId: id };
  }
  on('POST', '/requests/:id/accept', ({ u, params }) => acceptRequest(u, params.id));
  on('POST', '/requests/:id/decline', ({ u, params }) => {
    const r = db.get(
      `SELECT r.id FROM requests r JOIN trips t ON t.id = r.to_trip WHERE r.id = ? AND t.user = ? AND r.status = 'pending'`, params.id, u.id);
    need(r, 404, 'This request is no longer open.');
    db.run(`UPDATE requests SET status = 'declined' WHERE id = ?`, r.id);
    return { ok: true };
  });

  // ---------- the shared ride ----------
  on('GET', '/matches/:id', ({ u, params }) => matchOut(u, params.id));

  on('POST', '/matches/:id/messages', ({ u, params, body }) => {
    const { m, other } = myMatch(u, params.id);
    live(m);
    const text = String(body.body || '').trim();
    need(text.length >= 1 && text.length <= 500, 400, 'Messages can be up to 500 characters.');
    const recent = db.get('SELECT COUNT(*) n FROM messages WHERE match = ? AND user = ? AND at > ?', m.id, u.id, Date.now() - MIN).n;
    need(recent < 20, 429, 'Slow down a little.');
    db.run('INSERT INTO messages (match, user, body, at) VALUES (?, ?, ?, ?)', m.id, u.id, text, Date.now());
    bots?.onMessage(m, u.id);
    tell(m[`user_${other}`], `Message from ${firstName(u)}`, 'Open Koode to read it.');
    return matchOut(u, m.id);
  });

  on('POST', '/matches/:id/landed', ({ u, params }) => {
    const { m, side, other } = myMatch(u, params.id);
    live(m);
    if (!m[`landed_${side}`]) tell(m[`user_${other}`], `${firstName(u)} is at the meeting point`, 'Open Koode to see where to meet.');
    db.run(`UPDATE matches SET landed_${side} = COALESCE(landed_${side}, ?) WHERE id = ?`, Date.now(), m.id);
    bots?.onLanded(m, u.id);
    return matchOut(u, m.id);
  });

  on('POST', '/matches/:id/number', ({ u, params }) => {
    const { m, side, other } = myMatch(u, params.id);
    live(m);
    if (!m[`num_${side}`]) tell(m[`user_${other}`], `${firstName(u)} shared their number`, m[`num_${other}`] ? 'You can call each other now.' : 'Share yours to see it.');
    db.run(`UPDATE matches SET num_${side} = 1 WHERE id = ?`, m.id);
    bots?.onNumber(m, u.id);
    return matchOut(u, m.id);
  });

  on('POST', '/matches/:id/book', ({ u, params }) => {
    const { m } = myMatch(u, params.id);
    live(m);
    const r = db.run('UPDATE matches SET booker = ? WHERE id = ? AND (booker IS NULL OR booker = ?)', u.id, m.id, u.id);
    need(r.changes, 409, 'The other rider is already booking.');
    return matchOut(u, m.id);
  });

  on('POST', '/matches/:id/unbook', ({ u, params }) => {
    const { m } = myMatch(u, params.id);
    need(m.status === 'active' && m.booker === u.id, 409, 'You can’t change this now.');
    db.run('UPDATE matches SET booker = NULL WHERE id = ?', m.id);
    return matchOut(u, m.id);
  });

  // Either person can finish. The fare is between the two of them.
  on('POST', '/matches/:id/finish', ({ u, params }) => {
    const { m } = myMatch(u, params.id);
    live(m);
    db.tx(() => finishMatch(m));
    return matchOut(u, m.id);
  });

  on('POST', '/matches/:id/rate', ({ u, params, body }) => {
    const { m, other } = myMatch(u, params.id);
    need(m.status === 'done', 409, 'You can rate once the ride is finished.');
    need(isInt(body.stars, 1, 5), 400, 'Choose 1 to 5 stars.');
    db.run('INSERT OR IGNORE INTO ratings VALUES (?, ?, ?, ?)', m.id, u.id, m[`user_${other}`], body.stars);
    return matchOut(u, m.id);
  });

  // Ends a ride early and puts both trips back on the list.
  function endMatch(m) {
    db.run(`UPDATE matches SET status = 'ended' WHERE id = ?`, m.id);
    db.run(`UPDATE trips SET status = 'open' WHERE id IN (?, ?)`, m.trip_a, m.trip_b);
  }
  function finishMatch(m) {
    db.run(`UPDATE matches SET status = 'done' WHERE id = ?`, m.id);
    db.run(`UPDATE trips SET status = 'done' WHERE id IN (?, ?)`, m.trip_a, m.trip_b);
  }
  // Once both have met, the ride has happened, so its trips don't go back on the list.
  const stopMatch = (m) => (m.landed_a && m.landed_b ? finishMatch(m) : endMatch(m));

  on('POST', '/matches/:id/leave', ({ u, params }) => {
    const { m, other } = myMatch(u, params.id);
    live(m);
    db.tx(() => endMatch(m));
    tell(m[`user_${other}`], `${firstName(u)} left the match`, 'Your trip is back on the list, so you can ask someone else.');
    return { ok: true };
  });

  on('POST', '/matches/:id/report', ({ u, params, body }) => {
    const { m, other } = myMatch(u, params.id);
    const reason = String(body.reason || '').trim().slice(0, 500);
    need(reason, 400, 'Tell us what happened.');
    const about = m[`user_${other}`];
    db.tx(() => {
      db.run('INSERT INTO reports VALUES (?, ?, ?, ?, ?, ?)', randomUUID(), m.id, u.id, about, reason, Date.now());
      db.run('INSERT OR IGNORE INTO blocks VALUES (?, ?)', u.id, about);
      if (m.status === 'active') stopMatch(m);
    });
    if (m.status === 'active') tell(about, 'Your match has ended', 'Open Koode to see what’s next.');
    return { ok: true };
  });

  const bots = demo ? createDemo({ db, plan, worthIt, compatible, acceptRequest, userById }) : null;

  // ---------- http ----------
  const server = http.createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, {
        'content-type': 'application/json', 'cache-control': 'no-store',
        'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PUT, DELETE',
      });
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === 'OPTIONS') return send(200, {});
      const path = req.url.split('?')[0];
      const hit = routes.find((r) => r.method === req.method && r.re.test(path));
      need(hit, 404, 'Not found.');
      const ctx = { params: path.match(hit.re).groups ?? {}, ip: req.socket.remoteAddress, body: {} };
      if (!hit.open) {
        ctx.tokenHash = sha((req.headers.authorization || '').replace(/^Bearer /, ''));
        const s = db.get('SELECT * FROM sessions WHERE hash = ? AND expires > ?', ctx.tokenHash, Date.now());
        need(s, 401, 'Please log in again.');
        ctx.u = userById(s.user);
      }
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        need(raw.length < 10_000, 413, 'Too much data.');
      }
      if (raw) {
        try {
          ctx.body = JSON.parse(raw);
        } catch {
          throw new Fail(400, 'Bad request.');
        }
        need(ctx.body && typeof ctx.body === 'object', 400, 'Bad request.');
      }
      send(200, await hit.fn(ctx));
    } catch (e) {
      if (!e.status) console.error(e);
      send(e.status || 500, { error: e.status ? e.message : 'Something went wrong. Try again.' });
    }
  });
  server.on('close', () => {
    bots?.stop();
    db.close();
  });
  return server;
}
