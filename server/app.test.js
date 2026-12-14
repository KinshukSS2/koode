import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app.js';
import { leg, planShared, split, splitPlan } from './logic.js';
import { AREAS, ORIGINS, area, origin } from './places.js';
import { ROADS } from './roads.js';

const HOUR = 3_600_000;

const running = new Set();
after(() => running.forEach((x) => { x.close(); x.closeAllConnections(); })); // a failed test doesn't stop its own

async function boot(opts = {}) {
  const codes = {};
  const server = createApp({ sendOtp: async (p, c) => (codes[p] = c), ...opts });
  running.add(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (token, method, path, body) => {
    const r = await fetch(base + path, {
      method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', connection: 'close' },
      body: body && JSON.stringify(body),
    });
    return { status: r.status, ...(await r.json()) };
  };
  const join = async (phone, name, gender = 'man') => {
    await call('', 'POST', '/auth/request', { phone });
    const { token } = await call('', 'POST', '/auth/verify', { phone, code: codes[`+91${phone}`] });
    await call(token, 'PUT', '/me', { name, gender, adult: true });
    return (method, path, body) => call(token, method, path, body);
  };
  return { call, codes, join, stop: () => { running.delete(server); return new Promise((r) => server.close(r)); } };
}
const trip = (o = {}) => ({ origin: 'cok', dest: 'thrissur', flight: '6E 6701', terminal: 'T1', readyAt: Date.now() + 5 * HOUR, people: 1, bags: 1, ...o });

async function matched(s, a, b, ta = {}, tb = {}) {
  const A = (await a('POST', '/trips', trip(ta))).trip;
  const B = (await b('POST', '/trips', trip({ dest: 'chalakudy', ...tb }))).trip;
  await a('POST', `/trips/${A.id}/ask`, { tripId: B.id });
  const seen = (await b('GET', `/trips/${B.id}/matches`)).riders[0];
  return { A, B, id: (await b('POST', `/requests/${seen.requestId}/accept`)).matchId };
}

test('detour: on the way is cheap, opposite direction is not', async () => {
  const from = origin('cok');
  const good = await planShared(from, area('thrissur'), area('chalakudy'));
  assert.equal(good.first, 'b');
  assert.ok(good.detourMin <= 5);
  const bad = await planShared(from, area('thrissur'), area('kakkanad'));
  assert.ok(bad.detourMin > 15);
});

test('split: always adds up, and nobody pays more than alone', () => {
  assert.deepEqual(split(1400, 1400, 800), { a: 891, b: 509 });
  for (let i = 0; i < 2000; i++) {
    const [x, y] = [100 + (i * 37) % 3000, 100 + (i * 91) % 3000];
    const total = Math.max(x, y) + Math.floor(((x + y - Math.max(x, y)) * (i % 10)) / 10);
    const s = split(total, x, y);
    assert.equal(s.a + s.b, total);
    assert.ok(s.a <= x && s.b <= y);
  }
});

test('login: wrong codes run out, requests are limited, codes work once', async () => {
  const s = await boot();
  const phone = '9876543210';
  await s.call('', 'POST', '/auth/request', { phone });
  const good = s.codes[`+91${phone}`];
  const wrong = good === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await s.call('', 'POST', '/auth/verify', { phone, code: wrong })).status, 400);
  assert.equal((await s.call('', 'POST', '/auth/verify', { phone, code: good })).status, 400);
  await s.call('', 'POST', '/auth/request', { phone });
  const code = s.codes[`+91${phone}`];
  assert.equal((await s.call('', 'POST', '/auth/verify', { phone, code })).status, 200);
  assert.equal((await s.call('', 'POST', '/auth/verify', { phone, code })).status, 400);
  await s.call('', 'POST', '/auth/request', { phone });
  assert.equal((await s.call('', 'POST', '/auth/request', { phone })).status, 429);
  assert.equal((await s.call('', 'POST', '/auth/request', { phone: '12345' })).status, 400);
  assert.equal((await s.call('nope', 'GET', '/me')).status, 401);
  await s.stop();
});

test('two riders go from match to a finished ride', async () => {
  const s = await boot();
  const a = await s.join('9000000001', 'Asha Menon', 'woman');
  const b = await s.join('9000000002', 'Biju Thomas');
  const A = (await a('POST', '/trips', trip())).trip;
  const B = (await b('POST', '/trips', trip({ dest: 'chalakudy' }))).trip;

  const [rider] = (await a('GET', `/trips/${A.id}/matches`)).riders;
  assert.equal(rider.name, 'Biju');
  const text = JSON.stringify(rider);
  assert.ok(!text.includes('9000000002') && !text.includes('6E6701') && !text.includes('Thomas'));

  assert.equal((await a('POST', `/trips/${A.id}/ask`, { tripId: B.id })).status, 200);
  assert.equal((await a('POST', `/trips/${A.id}/ask`, { tripId: B.id })).status, 409);
  const ask = (await b('GET', `/trips/${B.id}/matches`)).riders[0];
  assert.equal(ask.state, 'askedYou');
  assert.equal((await a('POST', `/requests/${ask.requestId}/accept`)).status, 404); // can't accept your own
  const { matchId } = await b('POST', `/requests/${ask.requestId}/accept`);
  const p = `/matches/${matchId}`;

  await a('POST', `${p}/messages`, { body: 'At the exit' });
  let v = await b('GET', p);
  assert.equal(v.messages[0].body, 'At the exit');
  assert.equal(v.messages[0].mine, false);

  await a('POST', `${p}/number`);
  assert.equal((await b('GET', p)).them.phone, null); // one yes is not enough
  await b('POST', `${p}/number`);
  assert.equal((await b('GET', p)).them.phone, '+919000000001');

  await a('POST', `${p}/landed`);
  await a('POST', `${p}/book`);
  assert.equal((await b('POST', `${p}/book`)).status, 409);
  const done = await b('POST', `${p}/finish`); // either one can
  assert.equal(done.status, 'done');
  assert.equal((await a('POST', `${p}/finish`)).status, 409);
  assert.equal((await a('POST', `${p}/leave`)).status, 409);
  assert.equal((await b('GET', p)).them.phone, null); // number hidden again afterwards
  assert.equal((await b('GET', '/me')).matchId, matchId); // still there to rate
  await b('POST', `${p}/rate`, { stars: 5 });
  assert.equal((await a('GET', '/me')).user.rating, 5);
  const [past] = (await a('GET', '/me')).rides;
  assert.equal(past.share, (await a('GET', p)).estShare);
  assert.equal((await a('POST', '/trips', trip())).trip.status, 'open');
  await s.stop();
});

test('strangers can’t see or touch a ride', async () => {
  const s = await boot();
  const [a, b, c] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju'), await s.join('9000000003', 'Chris')];
  const { A, id } = await matched(s, a, b);
  for (const [m, path, body] of [
    ['GET', `/matches/${id}`], ['POST', `/matches/${id}/messages`, { body: 'x' }], ['POST', `/matches/${id}/number`],
    ['POST', `/matches/${id}/book`], ['POST', `/matches/${id}/leave`], ['POST', `/matches/${id}/report`, { reason: 'x' }],
    ['GET', `/trips/${A.id}/matches`], ['DELETE', `/trips/${A.id}`],
  ]) assert.equal((await c(m, path, body)).status, 404, path);
  await s.stop();
});

test('women-only, seats, time and distance are respected', async () => {
  const s = await boot();
  const w = await s.join('9000000001', 'Asha', 'woman');
  const W = (await w('POST', '/trips', trip({ womenOnly: true }))).trip;
  const m = await s.join('9000000002', 'Biju');
  const M = (await m('POST', '/trips', trip())).trip;
  assert.equal((await m('GET', `/trips/${M.id}/matches`)).riders.length, 0);
  assert.equal((await m('POST', `/trips/${M.id}/ask`, { tripId: W.id })).status, 409);
  assert.equal((await m('PUT', '/me', { name: 'Biju', gender: 'woman' })).status, 400);
  const add = async (n, o) => (await s.join(`900000001${n}`, `Rider ${n}x`, 'woman'))('POST', '/trips', trip(o));
  await add(1, { readyAt: Date.now() + 8 * HOUR });
  await add(2, { dest: 'kakkanad' });
  await add(3, { bags: 4 });
  assert.equal((await w('GET', `/trips/${W.id}/matches`)).riders.length, 0);
  await add(4, { dest: 'ollur' });
  assert.equal((await w('GET', `/trips/${W.id}/matches`)).riders.length, 1);
  const bad = await (await s.join('9000000020', 'Dev'))('POST', '/trips', trip({ womenOnly: true }));
  assert.equal(bad.status, 400);
  await s.stop();
});

test('terminals: matched by when people get out, and told one place to meet', async () => {
  const s = await boot();
  const [a, b, c] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju'), await s.join('9000000003', 'Chris')];
  const at = Date.now() + 5 * HOUR;
  assert.equal((await a('POST', '/trips', trip({ terminal: 'T9' }))).status, 400);
  // Domestic lands 50 min after international, but they walk out 25 min apart.
  const { A, id } = await matched(s, a, b, { readyAt: at + 50 * 60_000 }, { terminal: 'T3', readyAt: at });
  const [va, vb] = [await a('GET', `/matches/${id}`), await b('GET', `/matches/${id}`)];
  assert.match(va.meet.text, /T3/);
  assert.equal(va.meet.text, vb.meet.text);
  assert.deepEqual([va.meet.walk, vb.meet.walk], [true, false]);
  await a('POST', `/matches/${id}/leave`);
  await b('DELETE', '/me');
  // Landing together is too far apart once immigration is counted.
  await c('POST', '/trips', trip({ terminal: 'T3', readyAt: at + 60 * 60_000 }));
  assert.equal((await a('GET', `/trips/${A.id}/matches`)).riders.length, 0);
  const rail = await (await s.join('9000000004', 'Dev'))('POST', '/trips', trip({ origin: 'ers', flight: '', terminal: undefined }));
  assert.equal(rail.trip.terminal, null);
  await s.stop();
});

test('two people accepting the same rider: only one wins', async () => {
  const s = await boot();
  const [a, b, c] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju'), await s.join('9000000003', 'Chris')];
  const [A, B, C] = [(await a('POST', '/trips', trip())).trip, (await b('POST', '/trips', trip())).trip, (await c('POST', '/trips', trip())).trip];
  await a('POST', `/trips/${A.id}/ask`, { tripId: B.id });
  await a('POST', `/trips/${A.id}/ask`, { tripId: C.id });
  const rb = (await b('GET', `/trips/${B.id}/matches`)).riders.find((r) => r.state === 'askedYou').requestId;
  const rc = (await c('GET', `/trips/${C.id}/matches`)).riders.find((r) => r.state === 'askedYou').requestId;
  const out = await Promise.all([b('POST', `/requests/${rb}/accept`), c('POST', `/requests/${rc}/accept`)]);
  assert.equal(out.filter((x) => x.matchId).length, 1);
  await s.stop();
});

test('leaving reopens both trips, reporting blocks for good, deleting clears data', async () => {
  const s = await boot();
  const [a, b, c] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju'), await s.join('9000000003', 'Chris')];
  const { A, id } = await matched(s, a, b);
  await a('POST', `/matches/${id}/leave`);
  assert.equal((await a('GET', '/me')).trip.status, 'open');
  assert.equal((await a('GET', `/trips/${A.id}/matches`)).riders.length, 0); // not offered each other again
  const C = (await c('POST', '/trips', trip({ dest: 'ollur' }))).trip;
  await c('POST', `/trips/${C.id}/ask`, { tripId: A.id });
  const r = (await a('GET', `/trips/${A.id}/matches`)).riders[0];
  const m2 = (await a('POST', `/requests/${r.requestId}/accept`)).matchId;
  await a('POST', `/matches/${m2}/report`, { reason: 'Rude' });
  assert.equal((await a('GET', `/trips/${A.id}/matches`)).riders.length, 0);
  await a('DELETE', '/me');
  assert.equal((await a('GET', '/me')).status, 401);
  await s.stop();
});

test('demo riders accept and reply, and only their own person sees them', async () => {
  const s = await boot({ demo: true });
  const [a, b] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju')];
  const A = (await a('POST', '/trips', trip())).trip;
  const B = (await b('POST', '/trips', trip({ readyAt: Date.now() + 48 * HOUR }))).trip;
  const list = (await a('GET', `/trips/${A.id}/matches`)).riders;
  assert.equal(list.length, 3);
  assert.ok(list.every((x) => x.sample));
  assert.equal((await b('GET', `/trips/${B.id}/matches`)).riders.length, 3);
  await a('POST', `/trips/${A.id}/ask`, { tripId: list[0].tripId });
  await new Promise((r) => setTimeout(r, 4200));
  const { matchId } = await a('GET', '/me');
  assert.equal((await a('GET', `/matches/${matchId}`)).messages.length, 1);
  await s.stop();
});

test('a delayed rider can change their time, before and after matching', async () => {
  const s = await boot();
  const [a, b, c] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju'), await s.join('9000000003', 'Chris')];
  const at = Date.now() + 5 * HOUR;
  const A = (await a('POST', '/trips', trip({ readyAt: at }))).trip;
  const B = (await b('POST', '/trips', trip({ dest: 'chalakudy', readyAt: at }))).trip;
  const move = (who, t, readyAt) => who('PUT', `/trips/${t.id}`, { readyAt });
  assert.equal((await move(c, A, at + HOUR)).status, 404);
  assert.equal((await move(a, A, Date.now() - 2 * HOUR)).status, 400);

  // Too far apart now, so the request goes. Once they line up again, they can ask again.
  await a('POST', `/trips/${A.id}/ask`, { tripId: B.id });
  assert.equal((await move(a, A, at + 2 * HOUR)).trip.readyAt, at + 2 * HOUR);
  assert.equal((await b('GET', `/trips/${B.id}/matches`)).riders.length, 0);
  await move(b, B, at + 2 * HOUR);
  assert.equal((await a('POST', `/trips/${A.id}/ask`, { tripId: B.id })).status, 200);
  const ask = (await b('GET', `/trips/${B.id}/matches`)).riders[0];
  assert.equal(ask.state, 'askedYou');
  const { matchId } = await b('POST', `/requests/${ask.requestId}/accept`);

  // Matched: the match stays, and the other rider sees the new time and a message.
  await move(a, A, at + 4 * HOUR);
  const v = await b('GET', `/matches/${matchId}`);
  assert.equal(v.status, 'active');
  assert.equal(v.them.readyAt - v.me.readyAt, 2 * HOUR);
  assert.match(v.messages.at(-1).body, /time has changed/);
  await b('POST', `/matches/${matchId}/landed`);
  assert.equal((await move(b, B, at)).status, 409);
  await s.stop();
});

test('reporting after meeting doesn’t put the trip back on the list', async () => {
  const s = await boot();
  const [a, b] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju')];
  const { id } = await matched(s, a, b);
  for (const who of [a, b]) await who('POST', `/matches/${id}/landed`);
  await b('POST', `/matches/${id}/report`, { reason: 'Rude' });
  for (const who of [a, b]) {
    const me = await who('GET', '/me');
    assert.deepEqual([me.trip, me.matchId], [null, null]);
  }
  await s.stop();
});

test('login: foreign numbers work, and never turn into an Indian one', async () => {
  const s = await boot();
  const ask = (phone, country) => s.call('', 'POST', '/auth/request', { phone, country });
  for (const [phone, country, full] of [
    ['50 123 4567', '971', '+971501234567'], ['0501234568', '971', '+971501234568'], ['+971 50 123 4569', '91', '+971501234569'],
    ['+1 650 555 0100', '91', '+16505550100'], ['07700 900123', '44', '+447700900123'], ['+91 98765 43210', '971', '+919876543210'],
    ['09876543211', undefined, '+919876543211'], ['919876543212', '91', '+919876543212'],
  ]) {
    assert.equal((await ask(phone, country)).status, 200, phone);
    assert.ok(s.codes[full], full);
  }
  assert.equal(Object.keys(s.codes).length, 8);
  assert.equal((await ask('+7 912 345 6789')).status, 400);
  assert.equal((await ask('1234567', '971')).status, 400);
  const v = await s.call('', 'POST', '/auth/verify', { phone: '0501234567', country: '971', code: s.codes['+971501234567'] });
  assert.equal(v.user.phone, '+971501234567');
  await s.stop();
});

test('notifications: reach the other rider, stay private, stop at logout, never break a request', async () => {
  const sent = [];
  let fail = false;
  const s = await boot({ sendPush: async (to, note) => { if (fail) throw new Error('offline'); sent.push({ to: to[0], ...note }); return []; } });
  const [a, b] = [await s.join('9000000001', 'Asha Menon'), await s.join('9000000002', 'Biju Thomas')];
  const [ta, tb] = ['ExponentPushToken[aaaaaaaaaaaaaaaa]', 'ExponentPushToken[bbbbbbbbbbbbbbbb]'];
  assert.equal((await a('POST', '/push', { token: 'nope' })).status, 400);
  await a('POST', '/push', { token: ta });
  await b('POST', '/push', { token: tb });
  const { id } = await matched(s, a, b);
  await a('POST', `/matches/${id}/messages`, { body: 'secret plan' });
  assert.deepEqual(sent.map((x) => x.to), [tb, ta, tb]);
  assert.ok(!/secret|Menon|Thomas|90000|6E/.test(JSON.stringify(sent)));
  const log = console.error;
  console.error = () => {};
  fail = true;
  assert.equal((await b('POST', `/matches/${id}/messages`, { body: 'ok' })).status, 'active');
  fail = false;
  await new Promise((r) => setImmediate(r));
  console.error = log;
  await b('POST', '/auth/logout');
  await a('POST', `/matches/${id}/leave`);
  assert.equal(sent.length, 3);
  await s.stop();
});

test('a database from the first version still opens', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { DatabaseSync } = await import('node:sqlite');
  const { openDb } = await import('./db.js');
  const dir = mkdtempSync(`${tmpdir()}/koode-`);
  const old = new DatabaseSync(`${dir}/old.db`);
  old.exec('CREATE TABLE sessions (hash TEXT PRIMARY KEY, user TEXT, expires INTEGER); CREATE TABLE matches (id TEXT PRIMARY KEY, trip_a TEXT, trip_b TEXT, status TEXT); CREATE TABLE trips (id TEXT PRIMARY KEY, status TEXT, origin TEXT, ready_at INTEGER)');
  old.exec(`INSERT INTO matches VALUES ('m', 'x', 'y', 'fare'); INSERT INTO trips (id, status) VALUES ('x', 'matched'), ('y', 'matched'), ('z', 'open')`);
  old.close();
  for (let i = 0; i < 2; i++) {
    const db = openDb(`${dir}/old.db`);
    db.get('SELECT push FROM sessions');
    assert.equal(db.get('SELECT status FROM matches').status, 'done');
    assert.deepEqual(db.all('SELECT status FROM trips ORDER BY id').map((t) => t.status), ['done', 'done', 'open']);
    db.get('SELECT terminal FROM trips');
    db.close();
  }
  rmSync(dir, { recursive: true });
});

test('roads: every route has a real distance, and the ride shows it to both', async () => {
  for (const from of [...ORIGINS, ...AREAS]) for (const to of AREAS) {
    if (from !== to) assert.ok(ROADS[`${from.lng},${from.lat};${to.lng},${to.lat}`], `${from.name} to ${to.name}: run \`npm run roads\``);
  }
  const { km } = await leg(origin('cok'), area('angamaly'));
  assert.ok(km > 5 && km < 9, `Angamaly is ${km} km`);
  const s = await boot();
  const [a, b] = [await s.join('9000000001', 'Asha'), await s.join('9000000002', 'Biju')];
  const { id } = await matched(s, a, b);
  const [va, vb] = [await a('GET', `/matches/${id}`), await b('GET', `/matches/${id}`)];
  assert.deepEqual([va.km.me, va.km.them], [vb.km.them, vb.km.me]);
  assert.ok(va.km.me > va.km.them && va.estShare > vb.estShare && va.part > 0.5);
  assert.equal(va.estShare + vb.estShare, va.estTotal);
  // Only the Thrissur rider passes the toll: Chalakudy is before it.
  assert.deepEqual(va.extras.map((x) => [x.name, x.who]), [['airport fee', 'both'], ['Paliyekkara toll', 'me']]);
  assert.deepEqual(vb.extras.map((x) => x.who), ['both', 'them']);
  await s.stop();
});

test('tolls: shared only when both pass them, and nobody pays more than alone', async () => {
  const cok = origin('cok');
  const who = async (x, y) => Object.fromEntries((await planShared(cok, area(x), area(y))).extras.map((e) => [e.name, e.who]));
  assert.deepEqual(await who('thrissur', 'ollur'), { 'airport fee': 'both', 'Paliyekkara toll': 'both' });
  assert.deepEqual(await who('thrissur', 'chalakudy'), { 'airport fee': 'both', 'Paliyekkara toll': 'a' });
  assert.deepEqual(await who('chalakudy', 'thrissur'), { 'airport fee': 'both', 'Paliyekkara toll': 'b' });
  assert.deepEqual(await who('cherthala', 'alappuzha'), { 'airport fee': 'both', 'Kumbalam toll': 'both' });
  assert.equal((await planShared(origin('ers'), area('aluva'), area('angamaly'))).extras.length, 0);

  assert.deepEqual(split(1150, 1000, 1000, [{ price: 60, who: 'both' }, { price: 90, who: 'a' }]), { a: 620, b: 530 });
  assert.deepEqual(split(0, 1000, 500, [{ price: 60, who: 'both' }]), { a: 0, b: 0 });
  for (const from of ORIGINS) for (const x of AREAS) for (const y of AREAS) {
    const p = await planShared(from, x, y);
    if (p.detourMin > 15 || p.total >= p.soloA + p.soloB) continue;
    const s = splitPlan(p);
    assert.equal(s.a + s.b, p.total);
    assert.ok(s.a <= p.soloA + 10 && s.b <= p.soloB + 10, `${from.id} ${x.id} ${y.id}: ${s.a}/${p.soloA} ${s.b}/${p.soloB}`);
  }
});
