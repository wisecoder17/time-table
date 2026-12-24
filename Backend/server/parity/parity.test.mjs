// Sends every case to the API at PARITY_BASE_URL and either records the
// answers and row changes, or compares them with the recordings.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, createDatabase, diff, dump, reset } from './lib/db.mjs';
import { normalise } from './lib/normalise.mjs';
import { cases, groupOf, ROUTES } from './cases.mjs';

const BASE_URL = process.env.PARITY_BASE_URL ?? 'http://127.0.0.1:8080';
const MODE = process.env.PARITY_MODE ?? 'replay';
const DIR = new URL('./recordings/', import.meta.url);
const all = cases();
const groups = [...new Set(all.map(groupOf))];
let db;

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
  const recorded = MODE === 'replay' && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const results = {};

  it.each(wanted)('$name', async (testCase) => {
    const result = await run(testCase);
    results[testCase.name] = result;
    if (MODE === 'record') return;
    expect(recorded, `no recording file for ${group}`).not.toBeNull();
    expect(recorded, 'case was never recorded').toHaveProperty([testCase.name]);
    expect(result).toEqual(recorded[testCase.name]);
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
