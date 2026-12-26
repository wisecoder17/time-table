// Scratch database for the parity suite. Everything here destroys data,
// so the target is checked before any connection is opened.
import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { seed } from '../seed.mjs';

export const config = {
  host: process.env.PARITY_DB_HOST ?? '127.0.0.1',
  port: Number(process.env.PARITY_DB_PORT ?? 3307),
  user: process.env.PARITY_DB_USER ?? 'root',
  password: process.env.PARITY_DB_PASSWORD ?? '',
  database: process.env.PARITY_DB_NAME ?? 'examtt3_parity',
};

export function assertScratchTarget({ host, port, database } = config) {
  if (host !== '127.0.0.1') throw new Error(`Refusing: database host must be 127.0.0.1, got ${host}`);
  if (!Number.isInteger(port) || port === 3306) throw new Error(`Refusing: port ${port} is not a scratch server`);
  if (!/^[a-z0-9_]*parity[a-z0-9_]*$/.test(database)) throw new Error(`Refusing: database name ${database} must contain "parity"`);
}

export async function connect(withDatabase = true) {
  assertScratchTarget();
  const { database, ...rest } = config;
  return mysql.createConnection({
    ...rest,
    ...(withDatabase ? { database } : {}),
    multipleStatements: true,
    dateStrings: true,
    charset: 'utf8mb4_general_ci',
  });
}

/** Rebuild the scratch database from Database/schema3.sql. */
export async function createDatabase() {
  // The audit table is added after the schema and left out of every comparison.
  const source = readFileSync(new URL('../../../../Database/schema3.sql', import.meta.url), 'utf8');
  const schema = source
    .replace(/^\s*CREATE DATABASE[^;]*;/gim, '')
    .replace(/^\s*USE\s+`?\w+`?\s*;/gim, '');
  const leftover = schema.split('\n').filter((line) => !line.trim().startsWith('--'))
    .filter((line) => /^\s*USE\s|DATABASE\s|`?examtt3`?\./i.test(line));
  if (leftover.length) throw new Error(`Refusing: schema still names a database: ${leftover[0]}`);

  const db = await connect(false);
  try {
    await db.query(`DROP DATABASE IF EXISTS \`${config.database}\``);
    await db.query(`CREATE DATABASE \`${config.database}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await db.query(`USE \`${config.database}\``);
    const [[where]] = await db.query('SELECT DATABASE() AS name, @@port AS port');
    if (where.name !== config.database || where.port !== config.port) {
      throw new Error(`Refusing: connected to ${where.name} on ${where.port}`);
    }
    await db.query(schema);
    await db.query(readFileSync(new URL('../../../../Database/audit_event.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../../../Database/access.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../../../Database/change_request.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../../../Database/data_lock.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../../../Database/generation_run.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../../../Database/timetable_result.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../../../Database/college_signoff.sql', import.meta.url), 'utf8'));
    if (process.env.PARITY_TARGET === 'ts') {
      // The administrator in the seed (user 1) is also the exam officer.
      await db.query('SET FOREIGN_KEY_CHECKS = 0');
      await db.query("INSERT IGNORE INTO role (id, name, code) VALUES (5, 'EXAM_OFFICER', 'EO')");
      await db.query('INSERT IGNORE INTO user_role (user_id, role_id) SELECT 1, id FROM role WHERE code = \'EO\'');
      await db.query('SET FOREIGN_KEY_CHECKS = 1');
    }
  } finally {
    await db.end();
  }
}

// Added for sign-in and extra roles; the previous API has neither.
const SIGN_IN_TABLES = ['user_session', 'user_role', 'user_disabled', 'change_request', 'data_lock', 'generation_run', 'timetable_entry', 'college_signoff'];

// Not part of schema3.sql. Built from the Java entity, only for the cases that ask for it.
const SEMESTER_TABLE = `CREATE TABLE student_semester_registration (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(22) NOT NULL,
  session VARCHAR(20) NOT NULL,
  semester INT NOT NULL,
  level INT DEFAULT 100,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (student_id, session, semester),
  FOREIGN KEY (student_id) REFERENCES student (matricNo) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function tableNames(db) {
  const [rows] = await db.query(
    'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name',
  );
  // Every write adds an audit row, which the previous API never did.
  return rows.map((r) => r.name).filter((name) => !name.startsWith('audit_event') && !SIGN_IN_TABLES.includes(name));
}

// State of each fixture straight after loading it. Rebuilding a table is slow,
// so later resets only rebuild tables whose rows or next id have moved.
const pristine = new Map();

async function state(db) {
  const [rows] = await db.query(
    'SELECT table_name AS name, auto_increment AS next FROM information_schema.tables WHERE table_schema = DATABASE()',
  );
  const next = new Map(rows.map((r) => [r.name, r.next]));
  const tables = await dump(db);
  return new Map(Object.entries(tables).map(([name, data]) => [name, JSON.stringify([data, next.get(name)])]));
}

/** Put every table back to the named fixture, ids included. */
export async function reset(db, fixture = 'base') {
  assertScratchTarget();
  await db.query('SET FOREIGN_KEY_CHECKS = 0');
  await db.query('DROP TABLE IF EXISTS student_semester_registration');
  if (fixture === 'semtable') await db.query(SEMESTER_TABLE);

  // Only one run may be open at a time, so none is carried between cases.
  await db.query('DELETE FROM generation_run');
  await db.query('DELETE FROM timetable_entry');
  await db.query('DELETE FROM college_signoff');

  const wanted = pristine.get(fixture);
  const current = wanted ? await state(db) : null;
  const stale = (await tableNames(db)).filter((name) => !wanted || current.get(name) !== wanted.get(name));
  for (const table of stale) await db.query(`TRUNCATE TABLE \`${table}\``);
  for (const [table, rows] of seed(fixture)) {
    if (!stale.includes(table)) continue;
    for (const row of rows) await db.query('INSERT INTO ?? SET ?', [table, row]);
  }
  await db.query('SET FOREIGN_KEY_CHECKS = 1');
  if (!wanted) pristine.set(fixture, await state(db));
}

async function primaryKeys(db) {
  const [rows] = await db.query(
    `SELECT table_name AS name, column_name AS col FROM information_schema.key_column_usage
     WHERE table_schema = DATABASE() AND constraint_name = 'PRIMARY' ORDER BY ordinal_position`,
  );
  const keys = new Map();
  for (const { name, col } of rows) keys.set(name, [...(keys.get(name) ?? []), col]);
  return keys;
}

/** Every table as { table: { primaryKey: row } }. */
export async function dump(db) {
  const keys = await primaryKeys(db);
  const tables = {};
  for (const table of await tableNames(db)) {
    const key = keys.get(table);
    if (!key) throw new Error(`Table ${table} has no primary key to compare rows by`);
    const [rows] = await db.query('SELECT * FROM ?? ORDER BY ??', [table, key]);
    tables[table] = Object.fromEntries(rows.map((row) => [key.map((column) => row[column]).join('|'), { ...row }]));
  }
  return tables;
}

/** Rows added, removed and changed between two dumps, matched by primary key. */
export function diff(before, after) {
  const changes = {};
  for (const table of Object.keys({ ...before, ...after })) {
    const old = new Map(Object.entries(before[table] ?? {}));
    const now = new Map(Object.entries(after[table] ?? {}));
    const added = [...now].filter(([key]) => !old.has(key)).map(([, row]) => row);
    const removed = [...old.keys()].filter((key) => !now.has(key));
    const changed = [...now].flatMap(([key, row]) => {
      if (!old.has(key)) return [];
      const fields = Object.fromEntries(Object.entries(row)
        .filter(([column, value]) => JSON.stringify(value) !== JSON.stringify(old.get(key)[column]))
        .map(([column, value]) => [column, [old.get(key)[column], value]]));
      return Object.keys(fields).length ? [{ key, fields }] : [];
    });
    if (added.length || removed.length || changed.length) changes[table] = { added, removed, changed };
  }
  return changes;
}
