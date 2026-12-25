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
  const recordedCase = (name) => recording(groupOf(testCase))[name];
  return EXCEPTIONS.filter((entry) => entry.match(testCase))
    .reduce((value, entry) => entry.expect(value, testCase, recordedCase), recorded);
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

async function run(testCase) {
  await reset(db, testCase.fixture);
  const before = await dump(db);
  const responses = [await send(testCase)];
  for (const step of testCase.then ?? []) responses.push(await send(step));
  const rows = diff(before, await dump(db));
  return normalise({ responses, rows });
}

beforeAll(async () => {
  await createDatabase();
  db = await connect();
  // Prove the API reads the database that is about to be reset, before any write.
  const marker = `canary ${randomUUID()}`.slice(0, 40);
  await reset(db, 'base');
  await db.query('INSERT INTO course SET ?', [{ code: 'ZZCANARY', title: marker }]);
  const { body } = await send({ method: 'GET', path: '/course/get', actor: null });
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

it('uses every exception, and each one changes something', () => {
  for (const entry of EXCEPTIONS) {
    const matched = all.filter((testCase) => entry.match(testCase));
    expect(matched.length, `${entry.id} matches no case`).toBeGreaterThan(0);
    for (const testCase of matched) {
      const recorded = recording(groupOf(testCase))?.[testCase.name];
      const recordedCase = (name) => recording(groupOf(testCase))[name];
      expect(entry.expect(recorded, testCase, recordedCase), `${entry.id} changes nothing for ${testCase.name}`)
        .not.toEqual(recorded);
    }
  }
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
