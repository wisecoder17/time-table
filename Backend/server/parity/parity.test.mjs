// Sends every case to the API at PARITY_BASE_URL and either records the
// answers and row changes, or compares them with the recordings.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, createDatabase, diff, dump, reset } from './lib/db.mjs';
import { normalise } from './lib/normalise.mjs';
import { cases, groupOf, ROUTES } from './cases.mjs';
import { EXCEPTIONS } from './exceptions.mjs';

const BASE_URL = process.env.PARITY_BASE_URL ?? 'http://127.0.0.1:8080';
const MODE = process.env.PARITY_MODE ?? 'replay';
const DIR = new URL('./recordings/', import.meta.url);
const TARGET = process.env.PARITY_TARGET ?? 'java';
if (TARGET === 'ts' && MODE === 'record') throw new Error('The recordings come from the Java API only.');
const all = cases();
const groups = [...new Set(all.map(groupOf))];
let db;

const files = new Map();
function recording(group) {
  if (!files.has(group)) {
    const file = new URL(`${group}.json`, DIR);
    files.set(group, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  }
  return files.get(group);
}

/** What this case should answer: the recording, unless an exception changes it. */
function expected(testCase) {
  const recorded = recording(groupOf(testCase))?.[testCase.name];
  if (TARGET !== 'ts' || recorded === undefined) return recorded;
  return applyExceptions(testCase, recorded).value;
}

/** Entries apply in order, each seeing what the ones before it made of the answer. */
function applyExceptions(testCase, recorded) {
  const recordedCase = (name) => recording(testCase.group ?? groupOf(testCase))[name];
  const applied = [];
  let value = recorded;
  for (const entry of EXCEPTIONS) {
    if (!entry.match(testCase, value, recordedCase)) continue;
    applied.push([entry.id, value]);
    value = entry.expect(value, testCase, recordedCase);
    applied.at(-1).push(value);
  }
  return { value, applied };
}

async function send({ method, path, actor, body, headers = {} }) {
  const response = await fetch(BASE_URL + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(actor == null ? {} : { 'X-Actor-Username': actor }),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = text;
  if (response.headers.get('content-type')?.includes('json')) parsed = JSON.parse(text);
  const result = { status: response.status, contentType: response.headers.get('content-type'), body: parsed };
  if (headers.Origin) {
    result.cors = Object.fromEntries([...response.headers].filter(([key]) => key.startsWith('access-control-')));
  }
  return result;
}

const lastAuditId = async () => (await db.query('SELECT COALESCE(MAX(id), 0) AS id FROM audit_event'))[0][0].id;

/** The entry's before and after must be the row as it stood and as it was left. */
function checkValues({ action, record_type: table, record_id: id, before_value, after_value }, before, after) {
  const row = (dumped) => {
    const { password: _hidden, ...rest } = dumped[table]?.[id] ?? {};
    return rest;
  };
  const what = `${action} ${table} ${id}`;
  if (action === 'create') expect(before_value, `${what} has a before`).toBeNull();
  else {
    expect(Object.keys(row(before)), `${what} was not there before`).not.toEqual([]);
    expect(JSON.parse(before_value), `${what}: before`).toMatchObject(row(before));
  }
  if (action === 'delete') {
    expect(after_value, `${what} has an after`).toBeNull();
    expect(after[table][id], `${what} is still there`).toBeUndefined();
  } else {
    expect(Object.keys(row(after)), `${what} is not there after`).not.toEqual([]);
    expect(JSON.parse(after_value), `${what}: after`).toMatchObject(row(after));
  }
}

/** The audit log has no Java counterpart, so it is checked on its own. */
async function checkAudit(testCase, response, rows, since, before, after) {
  const [events] = await db.query('SELECT * FROM audit_event WHERE id > ?', [since]);
  expect(JSON.stringify(events), 'a password or hash reached the audit log').not.toMatch(/password|\$2[aby]\$/i);
  const outcomes = events.map((event) => event.outcome);
  for (const event of events.filter((e) => e.outcome === 'allowed' && !['trigger', 'signin', 'signout'].includes(e.action))) checkValues(event, before, after);
  if (Object.keys(rows).length) expect(outcomes, 'a change needs exactly one event').toEqual(['allowed']);
  else if (([403].includes(response.status) || (response.status === 401 && !testCase.path.startsWith('/users/login')))
    && testCase.method !== 'OPTIONS' && !testCase.headers?.Origin) {
    expect(outcomes, 'a refusal is recorded').toEqual(['denied']);
  } else expect(outcomes, 'nothing was refused').not.toContain('denied');
}

async function run(testCase) {
  await reset(db, testCase.fixture);
  const since = TARGET === 'ts' ? await lastAuditId() : 0;
  const before = await dump(db);
  const responses = [await send(testCase)];
  for (const step of testCase.then ?? []) responses.push(await send(step));
  const after = await dump(db);
  const rows = diff(before, after);
  if (TARGET === 'ts' && !testCase.then && testCase.method !== 'GET') {
    await checkAudit(testCase, responses[0], rows, since, before, after);
  }
  return normalise({ responses, rows });
}

beforeAll(async () => {
  await createDatabase();
  db = await connect();
  // Prove the API reads the database that is about to be reset, before any write.
  const marker = `canary ${randomUUID()}`.slice(0, 40);
  await reset(db, 'base');
  await db.query('INSERT INTO course SET ?', [{ code: 'ZZCANARY', title: marker }]);
  const { body } = await send({ method: 'GET', path: '/course/get', actor: 'parity_ad' });
  if (!Array.isArray(body) || !body.some((course) => course.title === marker)) {
    throw new Error(`The API at ${BASE_URL} is not using the parity database. Nothing was sent.`);
  }
}, 180_000);

afterAll(async () => {
  await db?.end();
});

it('has a case for every route', () => {
  const covered = new Set(all.map((testCase) => testCase.route));
  expect(ROUTES.filter((entry) => !covered.has(entry.route))).toEqual([]);
  expect(new Set(all.map((testCase) => testCase.name)).size).toBe(all.length);
});

it('uses every exception, and each use changes something', () => {
  const used = new Set();
  for (const testCase of all) {
    for (const [id, before, after] of applyExceptions(testCase, recording(groupOf(testCase))?.[testCase.name]).applied) {
      used.add(id);
      expect(after, `${id} changes nothing for ${testCase.name}`).not.toEqual(before);
    }
  }
  expect(EXCEPTIONS.map((entry) => entry.id).filter((id) => !used.has(id))).toEqual([]);
});

const javaControllers = new URL('../../untitled2/src/main/java/com/example/springproject/controller/', import.meta.url);

it.skipIf(!existsSync(javaControllers))('lists every mapping in the Java controllers', () => {
  const mapped = [];
  for (const file of readdirSync(javaControllers)) {
    const source = readFileSync(new URL(file, javaControllers), 'utf8');
    const prefixes = [...(/@RequestMapping\(([^)]*)\)/.exec(source)?.[1] ?? '""').matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    for (const [, verb, , path = ''] of source.matchAll(/@(Get|Post|Put|Delete|Patch)Mapping(\(\s*"([^"]*)"\s*\))?/g)) {
      for (const prefix of prefixes) mapped.push(`${verb.toUpperCase()} ${prefix}${path.replace(':.+', '')}`);
    }
  }
  expect(ROUTES.map((entry) => entry.route).sort()).toEqual(mapped.sort());
});

// Every change the suite knows of, tried again with nowhere to write its audit entry.
it.skipIf(TARGET !== 'ts' || MODE !== 'replay')('makes no change when the audit entry cannot be written', async () => {
  const writes = all.filter((c) => !c.then && c.method !== 'GET' && Object.keys(expected(c)?.rows ?? {}).length);
  expect(writes.length).toBeGreaterThan(50);
  const made = [];
  for (const testCase of writes) {
    await reset(db, testCase.fixture);
    const before = await dump(db);
    await db.query('RENAME TABLE audit_event TO audit_event_off');
    try {
      const { status } = await send(testCase);
      const changed = Object.keys(diff(before, await dump(db))).length > 0;
      if (status !== 500 || changed) made.push(`${testCase.name}: ${status}${changed ? ', changed' : ''}`);
    } finally {
      await db.query('RENAME TABLE audit_event_off TO audit_event');
    }
  }
  expect(made).toEqual([]);
}, 900_000);

describe.each(groups)('%s', (group) => {
  const file = new URL(`${group}.json`, DIR);
  const wanted = all.filter((testCase) => groupOf(testCase) === group);
  const recorded = MODE === 'replay' ? recording(group) : null;
  const results = {};

  it.each(wanted)('$name', async (testCase) => {
    const result = await run(testCase);
    results[testCase.name] = result;
    if (MODE === 'record') return;
    expect(recorded, `no recording file for ${group}`).not.toBeNull();
    expect(recorded, 'case was never recorded').toHaveProperty([testCase.name]);
    expect(result).toEqual(expected(testCase));
  }, 180_000);

  if (MODE === 'replay') {
    it('has no recording without a case', () => {
      expect(Object.keys(recorded ?? {}).sort()).toEqual(wanted.map((testCase) => testCase.name).sort());
    });
  }

  afterAll(() => {
    if (MODE !== 'record') return;
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, `${JSON.stringify(results, null, 1)}\n`);
  });
});
