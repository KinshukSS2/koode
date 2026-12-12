import { DatabaseSync } from 'node:sqlite';

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, phone TEXT UNIQUE, name TEXT, gender TEXT,
    sample INTEGER DEFAULT 0, created INTEGER);
  CREATE TABLE IF NOT EXISTS otps (phone TEXT PRIMARY KEY, hash TEXT, expires INTEGER, tries INTEGER);
  CREATE TABLE IF NOT EXISTS otp_log (key TEXT, at INTEGER);
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user TEXT, expires INTEGER);
  CREATE TABLE IF NOT EXISTS trips (
    id TEXT PRIMARY KEY, user TEXT, origin TEXT, dest TEXT, flight TEXT, ready_at INTEGER,
    people INTEGER, bags INTEGER, women_only INTEGER, status TEXT, sample_for TEXT, created INTEGER, terminal TEXT);
  CREATE INDEX IF NOT EXISTS trips_open ON trips (status, origin, ready_at);
  CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, from_trip TEXT, to_trip TEXT, status TEXT, created INTEGER,
    UNIQUE (from_trip, to_trip));
  CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY, trip_a TEXT, trip_b TEXT, user_a TEXT, user_b TEXT, first TEXT,
    detour INTEGER, min INTEGER, est_total INTEGER, solo_a INTEGER, solo_b INTEGER,
    status TEXT, booker TEXT, landed_a INTEGER, landed_b INTEGER,
    num_a INTEGER DEFAULT 0, num_b INTEGER DEFAULT 0, created INTEGER);
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, match TEXT, user TEXT, body TEXT, at INTEGER);
  CREATE TABLE IF NOT EXISTS ratings (match TEXT, by TEXT, about TEXT, stars INTEGER, PRIMARY KEY (match, by));
  CREATE TABLE IF NOT EXISTS blocks (a TEXT, b TEXT, PRIMARY KEY (a, b));
  CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, match TEXT, by TEXT, about TEXT, reason TEXT, at INTEGER);
  `);
  // Columns added after the first version, for databases made before them.
  const addColumn = (table, name, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  };
  addColumn('trips', 'terminal', 'TEXT');
  addColumn('sessions', 'push', 'TEXT');
  for (const km of ['km', 'km_a', 'km_b']) addColumn('matches', km, 'REAL');
  addColumn('matches', 'extras', 'TEXT'); // tolls and the airport fee
  // Rides left at the payment step, from when the app still had one.
  db.exec(`UPDATE trips SET status = 'done' WHERE id IN (SELECT trip_a FROM matches WHERE status = 'fare' UNION SELECT trip_b FROM matches WHERE status = 'fare');
  UPDATE matches SET status = 'done' WHERE status = 'fare';`);
  return {
    get: (sql, ...p) => db.prepare(sql).get(...p),
    all: (sql, ...p) => db.prepare(sql).all(...p),
    run: (sql, ...p) => db.prepare(sql).run(...p),
    tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => db.close(),
  };
}
