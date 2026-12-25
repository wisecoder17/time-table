// Signs in for real as each role and tries every route. Needs the API started
// normally (npm start) against the parity database; no test header is involved.
// Usage: ACCESS_BASE_URL=http://127.0.0.1:8082 npm run access
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cases } from './cases.mjs';
import { connect, createDatabase, reset } from './lib/db.mjs';
import { RIGHTS } from './permissions.mjs';
import { JAVA_HASH, PASSWORD } from './seed.mjs';

const BASE_URL = process.env.ACCESS_BASE_URL ?? 'http://127.0.0.1:8082';
// name -> [primary role id, college, department, extra role id, roles held]
const PEOPLE = {
  admin: [1, null, null, null, ['AD']],
  officer: [5, null, null, null, ['EO']],
  adminOfficer: [1, null, null, 5, ['AD', 'EO']],
  rep: [2, 1, null, null, ['CR']],
  repOfficer: [2, 1, null, 5, ['CR', 'EO']],
  otherRep: [2, 2, null, null, ['CR']],
  deptRep: [3, 1, 1, null, ['DR']],
  lecturer: [4, 1, 1, null, ['ST']],
};
// The example request for each of these changes something owned by college 1.
const COLLEGE_OWNED = /^(PUT|DELETE|POST) \/(venue|student|staff|registration|sem)\//;

let db;
const signedIn = {};
const all = cases();
const example = (route) => all.find((c) => c.name === `${route} | valid as AD`);

async function load(fixture) {
  await reset(db, fixture);
  await db.query('TRUNCATE user_session');
  await db.query('DELETE FROM user_role');
  await db.query("INSERT IGNORE INTO role (id, name, code) VALUES (5, 'EXAM_OFFICER', 'EO')");
  let id = 100;
  for (const [name, [role, college, department, extra]] of Object.entries(PEOPLE)) {
    id += 1;
    await db.query('DELETE FROM users WHERE id = ?', [id]);
    await db.query('INSERT INTO users SET ?', [{ id, username: name, password: JAVA_HASH, role_id: role, college_id: college, department_id: department }]);
    if (extra) await db.query('INSERT INTO user_role VALUES (?, ?)', [id, extra]);
  }
}

async function request(method, path, { as, body, headers = {}, csrf = true } = {}) {
  const session = signedIn[as];
  const response = await fetch(BASE_URL + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(session ? { Cookie: session.cookie } : {}),
      ...(session && csrf ? { 'X-CSRF-Token': session.csrfToken } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, text, cookie: response.headers.get('set-cookie') };
}

async function signIn(name) {
  const login = await request('POST', '/users/login', { body: { username: name, password: PASSWORD } });
  expect(login.status, `${name} signs in`).toBe(200);
  expect(login.cookie).toMatch(/HttpOnly/);
  signedIn[name] = { cookie: login.cookie.split(';')[0] };
  const me = JSON.parse((await request('GET', '/auth/me', { as: name })).text);
  signedIn[name].csrfToken = me.csrfToken;
  expect([...me.roles].sort(), `${name} holds`).toEqual(PEOPLE[name][4]);
}

async function fresh(fixture, ...names) {
  await load(fixture);
  for (const name of names) await signIn(name);
}

beforeAll(async () => {
  process.env.PARITY_TARGET = 'ts';
  await createDatabase();
  db = await connect();
}, 180_000);

afterAll(async () => {
  await db?.end();
});

const ROUTES = Object.entries(RIGHTS).filter(([, roles]) => roles !== null);

describe.each(ROUTES)('%s', (route, roles) => {
  const [method] = route.split(' ');
  // The semester table is missing from the schema file, so these need the fixture that adds it.
  const sample = { ...example(route), ...(route.includes(' /sem/') ? { fixture: 'semtable' } : {}) };

  it('refuses someone who is not signed in', async () => {
    await load(sample.fixture);
    const answer = await request(method, sample.path, { body: sample.body, headers: { 'X-Actor-Username': 'adminOfficer' } });
    expect(answer.status).toBe(401);
  });

  it.each(Object.keys(PEOPLE))('%s', async (name) => {
    const held = PEOPLE[name][4];
    await fresh(sample.fixture, name);
    const answer = await request(method, sample.path, { as: name, body: sample.body });
    let allowed = held.some((role) => roles.includes(role));
    // A rep from the other college reaches nothing of college 1, unless also university-wide.
    if (name === 'otherRep' && method !== 'GET' && COLLEGE_OWNED.test(route)) allowed = false;
    // The example reads an account of college 1, which its own rep may see.
    if (route === 'GET /users/{username}') allowed = held.includes('AD') || ['rep', 'repOfficer'].includes(name);
    if (allowed) expect([401, 403], answer.text).not.toContain(answer.status);
    else expect(answer.status, answer.text).toBe(403);
  });
});

describe('sessions', () => {
  const add = { code: 'NEW101', title: 'New Course', unit: 3, semester: 1 };

  it('ignores the test header', async () => {
    await load('base');
    expect((await request('GET', '/course/get', { headers: { 'X-Actor-Username': 'admin' } })).status).toBe(401);
  });

  it('refuses a change without the session token', async () => {
    await fresh('base', 'admin');
    expect((await request('POST', '/course/done', { as: 'admin', body: add, csrf: false })).status).toBe(403);
    expect((await request('POST', '/course/done', { as: 'admin', body: add })).status).toBe(200);
  });

  it('ends at sign-out', async () => {
    await fresh('base', 'admin');
    expect((await request('POST', '/auth/logout', { as: 'admin', body: {} })).status).toBe(200);
    expect((await request('GET', '/course/get', { as: 'admin' })).status).toBe(401);
  });

  it('ends when it expires', async () => {
    await fresh('base', 'admin');
    await db.query('UPDATE user_session SET expires_at = NOW() - INTERVAL 1 MINUTE');
    expect((await request('GET', '/course/get', { as: 'admin' })).status).toBe(401);
  });

  it('stores no usable token', async () => {
    await fresh('base', 'admin');
    const [[row]] = await db.query('SELECT token_hash FROM user_session');
    expect(signedIn.admin.cookie).not.toContain(row.token_hash);
  });

  it('lets an administrator give and take roles, but keeps one administrator', async () => {
    await fresh('base', 'admin', 'rep');
    const give = (as, username, roles) => request('PUT', `/users/${username}/roles`, { as, body: { roles } });
    expect((await give('rep', 'rep', ['AD'])).status).toBe(403);
    expect((await give('admin', 'rep', ['EO'])).status).toBe(200);
    expect((await request('GET', '/constraint/history', { as: 'rep' })).status).toBe(200);
    expect((await give('admin', 'rep', [])).status).toBe(200);
    expect((await request('GET', '/constraint/history', { as: 'rep' })).status).toBe(403);
    // parity_ad, admin and adminOfficer are the other administrators.
    await db.query("DELETE FROM users WHERE username IN ('parity_ad', 'adminOfficer')");
    await db.query("INSERT INTO user_role SELECT id, 1 FROM users WHERE username = 'rep'");
    expect((await give('admin', 'rep', [])).status).toBe(200);
  });

  it('slows down password guessing', async () => {
    await load('base');
    const guess = () => request('POST', '/users/login', { body: { username: 'lecturer', password: 'wrong-guess' } });
    for (let i = 0; i < 10; i += 1) expect((await guess()).status).toBe(401);
    expect((await guess()).status).toBe(429);
  });
});
