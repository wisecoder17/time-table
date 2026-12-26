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

// Routes whose example request fails for a reason that has nothing to do with access.
const KNOWN_FAILURES = {};

// Requests that succeed, where the recorded example is one that fails whoever sends it.
const BODIES = {
  // The column has no default, so an id has to be sent.
  'POST /registration/post': (body) => ({ ...body, internalReferenceId: 7 }),
  // The target session needs an enrolment, which this one has.
  'PUT /registration/update/{id}': () => ({ session: '2030/2031', semester: 1 }),
};

// Routes the recorded Java system never had.
const NEW_ROUTES = {
  'GET /audit': { path: '/audit', fixture: 'base' },
  'GET /checks': { path: '/checks', fixture: 'base' },
  'GET /signoffs': { path: '/signoffs', fixture: 'base' },
  'POST /signoffs': { path: '/signoffs', fixture: 'base' },
  'DELETE /signoffs/{collegeId}': { path: '/signoffs/1', fixture: 'base' },
  'GET /runs': { path: '/runs', fixture: 'base' },
  'GET /runs/{id}/timetable': { path: '/runs/{id}/timetable', fixture: 'base' },
  'POST /runs/{id}/cancel': { path: '/runs/{id}/cancel', body: {}, fixture: 'base' },
  'GET /data-lock': { path: '/data-lock', fixture: 'base' },
  'POST /data-lock': { path: '/data-lock', body: { locked: true }, fixture: 'base' },
  'GET /requests': { path: '/requests', fixture: 'base' },
  'POST /requests': { path: '/requests', body: { type: 'report', kind: 'course', category: 'other', reason: 'test' }, fixture: 'base' },
  // The request these act on is made per test; {id} is filled in there.
  'POST /requests/{id}/withdraw': { path: '/requests/{id}/withdraw', body: {}, fixture: 'base' },
  'POST /requests/{id}/accept': { path: '/requests/{id}/accept', body: {}, fixture: 'base' },
  'POST /requests/{id}/decline': { path: '/requests/{id}/decline', body: { note: 'no' }, fixture: 'base' },
  'POST /requests/{id}/resolve': { path: '/requests/{id}/resolve', body: { note: 'done' }, fixture: 'base' },
  'POST /auth/password': { path: '/auth/password', body: { currentPassword: PASSWORD, newPassword: 'another-pass-1' }, fixture: 'base' },
  'PUT /users/{username}/password': { path: '/users/parity_plain/password', body: { password: 'another-pass-1' }, fixture: 'base' },
  'PUT /users/{username}': { path: '/users/parity_plain', body: { role: { id: 4 }, college: { id: 1 }, department: { id: 1 } }, fixture: 'base' },
  'PUT /users/{username}/status': { path: '/users/parity_plain/status', body: { disabled: true }, fixture: 'base' },
};

let db;
const signedIn = {};
const all = cases();
const example = (route) => all.find((c) => c.name === `${route} | valid as AD`);

async function load(fixture) {
  // These two point at users and roles, which the reset empties.
  await db.query('DELETE FROM user_session');
  await db.query('DELETE FROM user_role');
  await db.query('DELETE FROM user_disabled');
  await db.query('DELETE FROM change_request');
  await db.query('DELETE FROM data_lock');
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

/** An open request for the decision routes to act on. */
async function openRequest(type, askedBy = 'lecturer') {
  const [[who]] = await db.query('SELECT id FROM users WHERE username = ?', [askedBy]);
  const [[course]] = await db.query('SELECT code, title FROM course ORDER BY code LIMIT 1');
  const change = type === 'change';
  const [result] = await db.query('INSERT INTO change_request SET ?', [{
    type, kind: 'course', category: change ? null : 'other', action: change ? 'change' : null,
    record_key: change ? course.code : null,
    before_value: change ? JSON.stringify({ title: course.title }) : null,
    proposed_value: change ? JSON.stringify({ title: 'Renamed Course' }) : null,
    reason: 'test', requested_by: who.id, requested_name: askedBy, created_at: '2030-01-01 00:00:00',
  }]);
  return result.insertId;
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
  const sample = { ...(NEW_ROUTES[route] ?? example(route)), ...(/ \/(sem|registration)\//.test(route) ? { fixture: 'semtable' } : {}) };
  if (BODIES[route]) sample.body = BODIES[route](sample.body);

  it('refuses someone who is not signed in', async () => {
    await load(sample.fixture);
    const answer = await request(method, sample.path, { body: sample.body, headers: { 'X-Actor-Username': 'adminOfficer' } });
    expect(answer.status).toBe(401);
  });

  it.each(Object.keys(PEOPLE))('%s', async (name) => {
    const held = PEOPLE[name][4];
    await fresh(sample.fixture, name);
    let path = sample.path;
    if (route.includes('/runs/{id}')) {
      const [run] = await db.query("INSERT INTO generation_run (requested_name, created_at) VALUES ('test', UTC_TIMESTAMP())");
      path = path.replace('{id}', run.insertId);
    }
    if (path.includes('{id}')) {
      const askedBy = route.endsWith('withdraw') ? name : 'lecturer';
      path = path.replace('{id}', await openRequest(route.endsWith('resolve') ? 'report' : 'change', askedBy));
    }
    const answer = await request(method, path, { as: name, body: sample.body });
    let allowed = held.some((role) => roles.includes(role));
    // A rep from the other college reaches nothing of college 1, unless also university-wide.
    if (name === 'otherRep' && method !== 'GET' && COLLEGE_OWNED.test(route)) allowed = false;
    // The example reads an account of college 1, which its own rep may see.
    if (route === 'GET /users/{username}') allowed = held.includes('AD') || ['rep', 'repOfficer'].includes(name);
    // Semester enrolment cannot succeed: its table is not in the schema file (see the fixture above).
    if (allowed) expect(answer.status, answer.text).toBeLessThan(KNOWN_FAILURES[route] ?? 400);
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
  });

  it('refuses to remove the last administrator', async () => {
    await fresh('base', 'rep');
    // Leave the rep as the only administrator, through an added role.
    await db.query("DELETE FROM users WHERE username IN ('parity_ad', 'admin', 'adminOfficer')");
    await db.query("INSERT INTO user_role SELECT id, 1 FROM users WHERE username = 'rep'");
    const answer = await request('PUT', '/users/rep/roles', { as: 'rep', body: { roles: [] } });
    expect(answer.status, answer.text).toBe(409);
    expect((await request('GET', '/users/all', { as: 'rep' })).status).toBe(200);
  });

  it.each(['officer', 'deptRep', 'lecturer'])('does not let %s give roles', async (name) => {
    await fresh('base', name);
    const answer = await request('PUT', `/users/${name}/roles`, { as: name, body: { roles: ['AD'] } });
    expect(answer.status, answer.text).toBe(403);
  });

  it('shows an exam officer who is also a rep only the college accounts', async () => {
    await fresh('base', 'repOfficer');
    const list = JSON.parse((await request('GET', '/users/all', { as: 'repOfficer' })).text);
    expect(list.length).toBeGreaterThan(0);
    expect(list.filter((user) => user.collegeId !== 1)).toEqual([]);
  });

  it('lists accounts and their added roles for an administrator only', async () => {
    await fresh('base', 'admin', 'officer', 'rep', 'deptRep', 'lecturer');
    for (const name of ['officer', 'rep', 'deptRep', 'lecturer']) {
      expect((await request('GET', '/auth/accounts', { as: name })).status, name).toBe(403);
    }
    expect((await request('GET', '/auth/accounts')).status).toBe(401);
    const answer = await request('GET', '/auth/accounts', { as: 'admin' });
    expect(answer.status).toBe(200);
    const { roles, accounts } = JSON.parse(answer.text);
    expect(roles.map((role) => role.code)).toEqual(expect.arrayContaining(['AD', 'EO', 'CR', 'DR', 'ST']));
    expect(accounts.find((a) => a.username === 'repOfficer').extraRoles).toEqual(['EO']);
    expect(answer.text).not.toMatch(/password|\$2[aby]\$/);
  });

  it('will not make a rep without the college or department to act for', async () => {
    await fresh('base', 'admin');
    const create = (extra) => request('POST', '/users/register', {
      as: 'admin', body: { username: 'new_rep', password: PASSWORD, ...extra },
    });
    expect((await create({ role: { id: 2 } })).status).toBe(400);
    expect((await create({ role: { id: 3 }, college: { id: 1 } })).status).toBe(400);
    expect((await create({ role: { id: 3 }, college: { id: 2 }, department: { id: 1 } })).status).toBe(400);
    const grant = await request('PUT', '/users/officer/roles', { as: 'admin', body: { roles: ['CR'] } });
    expect(grant.status, grant.text).toBe(400);
    expect((await create({ role: { id: 2 }, college: { id: 1 } })).status).toBe(200);
  });

  it('will not put a student in a department of another college', async () => {
    await fresh('base', 'admin');
    const create = (department) => request('POST', '/student/post', {
      as: 'admin', body: { matricNo: 'NEW-0009', fullName: 'New Student', programme: 'BSc Parity', level: 100, college: { id: 1 }, department: { id: department } },
    });
    expect((await create(2)).status).toBe(400);
    const made = await create(1);
    expect(made.status, made.text).toBe(200);
    const move = (body) => request('PUT', '/student/update/NEW-0009', { as: 'admin', body });
    expect((await move({ department: { id: 2 } })).status).toBe(400);
    // A record that already disagrees can still be renamed.
    await db.query("UPDATE student SET deptID = 2 WHERE matricNo = 'NEW-0009'");
    expect((await move({ fullName: 'Renamed', college: { id: 1 }, department: { id: 2 } })).status).toBe(200);
  });

  it('changes a password, keeping this sign-in and ending the others', async () => {
    await fresh('base', 'lecturer');
    const elsewhere = signedIn.lecturer;
    await signIn('lecturer');
    const change = (currentPassword, newPassword) =>
      request('POST', '/auth/password', { as: 'lecturer', body: { currentPassword, newPassword } });
    expect((await change('wrong-guess', 'another-pass-1')).status).toBe(400);
    expect((await change(PASSWORD, 'short')).status).toBe(400);
    expect((await change(PASSWORD, 'another-pass-1')).status).toBe(200);
    expect((await request('GET', '/course/get', { as: 'lecturer' })).status).toBe(200);
    signedIn.other = elsewhere;
    expect((await request('GET', '/course/get', { as: 'other' })).status).toBe(401);
    const login = (password) => request('POST', '/users/login', { body: { username: 'lecturer', password } });
    expect((await login(PASSWORD)).status).toBe(401);
    expect((await login('another-pass-1')).status).toBe(200);
    const [rows] = await db.query("SELECT after_value FROM audit_event WHERE record_type = 'users'");
    expect(JSON.stringify(rows)).not.toMatch(/another-pass-1|\$2[aby]\$/);
  });

  it('lets an administrator reset a password, which signs that person out', async () => {
    await fresh('base', 'admin', 'rep');
    const reset = (username) => request('PUT', `/users/${username}/password`, { as: 'admin', body: { password: 'another-pass-1' } });
    expect((await reset('admin')).status).toBe(400);
    expect((await reset('nobody')).status).toBe(404);
    expect((await reset('rep')).status).toBe(200);
    expect((await request('GET', '/course/get', { as: 'rep' })).status).toBe(401);
    expect((await request('POST', '/users/login', { body: { username: 'rep', password: 'another-pass-1' } })).status).toBe(200);
  });

  it('lets an administrator move an account and change its main role', async () => {
    await fresh('base', 'admin', 'lecturer');
    const edit = (username, body) => request('PUT', `/users/${username}`, { as: 'admin', body });
    expect((await edit('lecturer', { role: { id: 2 } })).status).toBe(400);
    expect((await edit('lecturer', { role: { id: 3 }, college: { id: 2 }, department: { id: 1 } })).status).toBe(400);
    expect((await edit('nobody', { role: { id: 4 } })).status).toBe(404);
    expect((await edit('lecturer', { role: { id: 2 }, college: { id: 2 } })).status).toBe(200);
    // The sign-in that was already open now has the new role.
    const me = JSON.parse((await request('GET', '/auth/me', { as: 'lecturer' })).text);
    expect(me.roles).toEqual(['CR']);
    expect(me.collegeId).toBe(2);
  });

  it('shuts a disabled account out until it is enabled again', async () => {
    await fresh('base', 'admin', 'rep');
    const set = (username, disabled) => request('PUT', `/users/${username}/status`, { as: 'admin', body: { disabled } });
    const login = () => request('POST', '/users/login', { body: { username: 'rep', password: PASSWORD } });
    expect((await set('admin', true)).status).toBe(400);
    expect((await set('rep', true)).status).toBe(200);
    expect((await request('GET', '/course/get', { as: 'rep' })).status).toBe(401);
    expect((await login()).status).toBe(401);
    const list = JSON.parse((await request('GET', '/auth/accounts', { as: 'admin' })).text);
    expect(list.accounts.find((a) => a.username === 'rep').disabled).toBe(true);
    expect((await set('rep', false)).status).toBe(200);
    expect((await login()).status).toBe(200);
  });

  it('does not count a disabled account as an administrator', async () => {
    await fresh('base', 'admin');
    await db.query("DELETE FROM users WHERE username IN ('parity_ad', 'adminOfficer')");
    await db.query("INSERT INTO user_role SELECT id, 1 FROM users WHERE username = 'rep'");
    await db.query("INSERT INTO user_disabled (user_id) SELECT id FROM users WHERE username = 'rep'");
    const answer = await request('PUT', '/users/admin', { as: 'admin', body: { role: { id: 4 } } });
    expect(answer.status, answer.text).toBe(409);
  });

  it('ends a sign-in left idle for an hour, or eight hours old', async () => {
    await fresh('base', 'admin', 'rep');
    const get = (as) => request('GET', '/course/get', { as });
    await db.query('UPDATE user_session SET last_seen_at = NOW() - INTERVAL 59 MINUTE');
    expect((await get('rep')).status).toBe(200);
    await db.query('UPDATE user_session SET last_seen_at = NOW() - INTERVAL 61 MINUTE');
    expect((await get('rep')).status).toBe(401);
    const [[left]] = await db.query('SELECT MAX(TIMESTAMPDIFF(MINUTE, created_at, expires_at)) AS minutes FROM user_session');
    expect(Number(left.minutes)).toBe(8 * 60);
  });

  it('refuses the second of two administrators disabling each other', async () => {
    const set = (as, username) => request('PUT', `/users/${username}/status`, { as, body: { disabled: true } });
    // Repeated, because without a lock the two only clash some of the time.
    for (let round = 0; round < 5; round += 1) {
      await fresh('base', 'admin', 'rep');
      await db.query("DELETE FROM users WHERE username IN ('parity_ad', 'adminOfficer')");
      await db.query("INSERT INTO user_role SELECT id, 1 FROM users WHERE username = 'rep'");
      const answers = await Promise.all([set('admin', 'rep'), set('rep', 'admin')]);
      expect(answers.filter((a) => a.status === 200).length, answers.map((a) => a.text).join(' | ')).toBe(1);
      const [[off]] = await db.query('SELECT COUNT(*) AS n FROM user_disabled');
      expect(Number(off.n)).toBe(1);
    }
  });

  const [change, decline] = ['accept', 'decline'].map((step) => (as, id, body = {}) =>
    request('POST', `/requests/${id}/${step}`, { as, body }));
  const suggest = (as, body) => request('POST', '/requests', { as, body: { reason: 'please', ...body } });
  const firstCourse = async () => (await db.query('SELECT code, title, unit FROM course ORDER BY code LIMIT 1'))[0][0];

  it('applies an accepted change once, however many accept it at the same time', async () => {
    await fresh('base', 'admin', 'officer', 'lecturer');
    const course = await firstCourse();
    const asked = await suggest('lecturer', { type: 'change', kind: 'course', action: 'change', recordKey: course.code, proposed: { title: 'Better Name' } });
    expect(asked.status, asked.text).toBe(200);
    const { id } = JSON.parse(asked.text);
    const answers = await Promise.all([change('admin', id), change('officer', id)]);
    expect(answers.map((a) => a.status).sort(), answers.map((a) => a.text).join(' | ')).toEqual([200, 409]);
    expect((await firstCourse()).title).toBe('Better Name');
    const [[events]] = await db.query("SELECT COUNT(*) AS n FROM audit_event WHERE record_type = 'course' AND record_id = ? AND id > (SELECT MAX(id) - 4 FROM audit_event)", [course.code]);
    expect(Number(events.n)).toBe(1);
  });

  it('will not overwrite a record that changed after the request', async () => {
    await fresh('base', 'admin', 'lecturer');
    const course = await firstCourse();
    const { id } = JSON.parse((await suggest('lecturer', { type: 'change', kind: 'course', action: 'change', recordKey: course.code, proposed: { title: 'Theirs' } })).text);
    await db.query('UPDATE course SET title = ? WHERE code = ?', ['Edited Since', course.code]);
    const answer = await change('admin', id);
    expect(answer.status, answer.text).toBe(409);
    expect((await firstCourse()).title).toBe('Edited Since');
    expect((await decline('admin', id, { note: 'superseded' })).status).toBe(200);
  });

  it('adds what was asked, and refuses a code that has since been taken', async () => {
    await fresh('base', 'admin', 'rep');
    const add = (proposed, kind) => suggest('rep', { type: 'change', kind, action: 'add', proposed });
    const venue = JSON.parse((await add({ venueCode: 'NEWV', name: 'New Hall', capacity: 50, centre: { id: 2 } }, 'venue')).text);
    expect((await change('admin', venue.id)).status).toBe(200);
    const [[made]] = await db.query("SELECT cenID, Capacity FROM venue WHERE vCode = 'NEWV'");
    expect([made.cenID, made.Capacity]).toEqual([1, 50]);
    const course = JSON.parse((await add({ code: 'NEW999', title: 'New' }, 'course')).text);
    await db.query("INSERT INTO course (code, title) VALUES ('NEW999', 'Taken')");
    expect((await change('admin', course.id)).status).toBe(409);
  });

  it("keeps requests to their owner, and venues to their college's rep", async () => {
    await fresh('base', 'rep', 'otherRep', 'deptRep');
    const [[venue]] = await db.query('SELECT ID FROM venue WHERE cenID = 1 LIMIT 1');
    const ask = { type: 'change', kind: 'venue', action: 'change', recordKey: String(venue.ID), proposed: { capacity: 7 } };
    expect((await suggest('otherRep', ask)).status).toBe(403);
    expect((await suggest('deptRep', ask)).status).toBe(403);
    const { id } = JSON.parse((await suggest('rep', ask)).text);
    expect(JSON.parse((await request('GET', '/requests', { as: 'otherRep' })).text)).toEqual([]);
    expect((await request('POST', `/requests/${id}/withdraw`, { as: 'otherRep', body: {} })).status).toBe(403);
    expect((await request('POST', `/requests/${id}/withdraw`, { as: 'rep', body: {} })).status).toBe(200);
  });

  it('resolves a report without touching any record', async () => {
    await fresh('base', 'admin', 'lecturer');
    const [courses] = await db.query('SELECT * FROM course ORDER BY code');
    const asked = await suggest('lecturer', { type: 'report', kind: 'course', category: 'clash', records: [courses[0].code, courses[1].code] });
    const { id } = JSON.parse(asked.text);
    expect((await change('admin', id)).status).toBe(400);
    expect((await request('POST', `/requests/${id}/resolve`, { as: 'admin', body: {} })).status).toBe(400);
    expect((await request('POST', `/requests/${id}/resolve`, { as: 'admin', body: { note: 'rule added' } })).status).toBe(200);
    expect((await db.query('SELECT * FROM course ORDER BY code'))[0]).toEqual(courses);
  });

  it('closes a rep\'s editing while the data is locked, and only the rep\'s', async () => {
    await fresh('base', 'rep', 'repOfficer', 'officer', 'admin');
    const [[student]] = await db.query('SELECT matricNo, fulLname FROM student WHERE cenID = 1 LIMIT 1');
    const rename = (as) => request('PUT', `/student/update/${student.matricNo}`, { as, body: { fullName: `By ${as}` } });
    const lock = (as, locked) => request('POST', '/data-lock', { as, body: { locked } });

    expect((await rename('rep')).status).toBe(200);
    expect((await lock('admin', true)).status).toBe(403);
    expect((await lock('officer', true)).status).toBe(200);
    const refused = await rename('rep');
    expect(refused.status, refused.text).toBe(403);
    expect(refused.text).toContain('locked');
    expect((await rename('admin')).status).toBe(200);
    expect((await rename('repOfficer')).status).toBe(200);
    expect((await request('GET', '/student/get', { as: 'rep' })).status).toBe(200);
    expect((await lock('officer', false)).status).toBe(200);
    expect((await rename('rep')).status).toBe(200);
  });

  it('shows an exam officer the setup records only, and an administrator all', async () => {
    await fresh('base', 'admin', 'officer');
    await db.query('DELETE FROM audit_event');
    expect((await request('POST', '/course/done', { as: 'admin', body: add })).status).toBe(200);
    expect((await request('POST', '/data-lock', { as: 'officer', body: { locked: false } })).status).toBe(200);
    // Refused: locking is for the exam officer.
    expect((await request('POST', '/data-lock', { as: 'admin', body: { locked: true } })).status).toBe(403);
    const read = async (as, query = '') => JSON.parse((await request('GET', `/audit${query}`, { as })).text);
    const kinds = (answer) => answer.events.map((event) => `${event.type} ${event.outcome}`);

    expect(kinds(await read('officer'))).toEqual(['POST /data-lock denied', 'data_lock allowed']);
    expect(kinds(await read('officer', '?type=course'))).toEqual([]);
    expect((await read('officer')).types).toEqual(['data_lock']);
    const all = await read('admin');
    expect(kinds(all)).toEqual(['POST /data-lock denied', 'data_lock allowed', 'course allowed']);
    expect(Math.abs(Date.now() - Date.parse(all.events[0].at))).toBeLessThan(60_000);
    expect(kinds(await read('admin', `?before=${all.events[1].id}`))).toEqual(['course allowed']);
  });

  it('records sign-ins and sign-outs for the administrator only', async () => {
    await fresh('base', 'admin', 'officer');
    await db.query('DELETE FROM audit_event');
    const attempt = (username, password) => request('POST', '/users/login', {
      body: { username, password }, headers: { 'X-Actor-Username': 'someoneElse' },
    });
    expect((await attempt('parity_cr', 'wrong-guess')).status).toBe(401);
    expect((await attempt('typed-a-secret-here', 'x')).status).toBe(401);
    await signIn('rep');
    expect((await request('POST', '/auth/logout', { as: 'rep', body: {} })).status).toBe(200);

    const rows = async () => (await db.query("SELECT actor_username AS name, action, outcome, reason, identity_verified AS proved FROM audit_event WHERE record_type = 'sign_in' ORDER BY id"))[0];
    expect((await rows()).map((row) => [row.name, row.action, row.outcome, row.reason, Number(row.proved)])).toEqual([
      ['parity_cr', 'signin', 'failed', 'Wrong credentials', 0],
      [null, 'signin', 'failed', 'Unknown name', 0],
      ['rep', 'signin', 'allowed', null, 1],
      ['rep', 'signout', 'allowed', null, 1],
    ]);
    expect(JSON.stringify(await db.query('SELECT * FROM audit_event'))).not.toContain('typed-a-secret-here');
    const seen = async (as) => JSON.parse((await request('GET', '/audit?type=sign_in', { as })).text).events.length;
    expect(await seen('admin')).toBe(4);
    expect(await seen('officer')).toBe(0);

    // Nine more wrong tries reach the limit; those made after it add nothing.
    for (let i = 0; i < 9; i += 1) await attempt('parity_cr', 'wrong-guess');
    const atLimit = (await rows()).length;
    expect((await rows()).filter((row) => row.reason?.startsWith('Too many')).length).toBe(1);
    expect((await attempt('parity_cr', 'wrong-guess')).status).toBe(429);
    expect((await rows()).length).toBe(atLimit);
  });

  it('keeps one run open at a time, and gives up on a silent generator', async () => {
    await fresh('base', 'officer');
    const start = () => request('POST', '/algorithm/trigger', { as: 'officer', body: {} });
    const runs = async () => JSON.parse((await request('GET', '/runs', { as: 'officer' })).text);
    const both = await Promise.all([start(), start()]);
    expect(both.map((answer) => answer.status).sort()).toEqual([200, 409]);
    const [first] = await runs();
    expect([first.status, first.requestedBy]).toEqual(['queued', 'officer']);
    expect(Math.abs(Date.now() - Date.parse(first.createdAt))).toBeLessThan(60_000);

    // A generator that goes quiet does not leave the run open for good.
    await db.query("UPDATE generation_run SET status = 'running', heartbeat_at = UTC_TIMESTAMP() - INTERVAL 5 MINUTE");
    expect((await runs())[0].status).toBe('failed');
    expect((await start()).status).toBe(200);

    const [second] = await runs();
    const cancel = (id) => request('POST', `/runs/${id}/cancel`, { as: 'officer', body: {} });
    expect((await cancel(second.id)).status).toBe(200);
    expect((await cancel(second.id)).status).toBe(409);
    expect((await runs())[0].status).toBe('cancelled');
    expect((await start()).status).toBe(200);
  });

  it('shows a timetable only for a finished run', async () => {
    await fresh('base', 'officer');
    const [run] = await db.query("INSERT INTO generation_run (requested_name, created_at) VALUES ('test', UTC_TIMESTAMP())");
    await db.query('INSERT INTO timetable_entry SET ?', [{ run_id: run.insertId, period: 2, course_code: 'ABC101', venue_code: 'V1' }]);
    const read = async () => JSON.parse((await request('GET', `/runs/${run.insertId}/timetable`, { as: 'officer' })).text);
    expect((await read()).entries).toEqual([]);
    await db.query("UPDATE generation_run SET status = 'done'");
    expect((await read()).entries).toMatchObject([{ period: 2, course: 'ABC101', venue: 'V1' }]);
    expect((await request('GET', '/runs/999999/timetable', { as: 'officer' })).status).toBe(404);
  });

  it('lists the data gaps for a settings record', async () => {
    await fresh('base', 'officer');
    const [made] = await db.query('INSERT INTO general_settings SET ?', [{
      days_per_week: 5, periods_per_day: 2, semester: 1, session: '1999/2000',
    }]);
    const read = async (path) => JSON.parse((await request('GET', path, { as: 'officer' })).text);
    const ids = (await read(`/checks?settingsId=${made.insertId}`)).gaps.map((gap) => gap.id);
    expect(ids).toEqual(expect.arrayContaining(['no-dates', 'no-registrations']));
    expect((await request('GET', '/checks?settingsId=999999', { as: 'officer' })).status).toBe(404);

    await db.query('UPDATE venue SET InUse = 1, Capacity = 0, actualcap = 0');
    const [[student]] = await db.query('SELECT matricNo FROM student LIMIT 1');
    const [[course]] = await db.query('SELECT code FROM course LIMIT 1');
    const [[centre]] = await db.query('SELECT id FROM centre LIMIT 1');
    await db.query('INSERT INTO registration SET ?', [{
      centreID: centre.id, ID: 1, matricNo: student.matricNo, courseCode: course.code,
      session: '1999/2000', semester: 1,
    }]);
    const gaps = (await read(`/checks?settingsId=${made.insertId}`)).gaps;
    expect(gaps.map((gap) => gap.id)).toEqual(expect.arrayContaining(['venue-capacity', 'too-big']));
    expect(gaps.map((gap) => gap.id)).not.toContain('no-registrations');
    expect(gaps.find((gap) => gap.id === 'too-big').examples).toEqual([course.code]);
  });

  it('records a college sign-off once, shows a rep only their college, and lets the officer reset it', async () => {
    await fresh('base', 'rep', 'otherRep', 'officer');
    const read = async (method, path, as) => {
      const answer = await request(method, path, { as });
      return { status: answer.status, ...JSON.parse(answer.text) };
    };
    const mine = await read('POST', '/signoffs', 'rep');
    expect(mine.colleges).toMatchObject([{ id: 1, signedBy: 'rep' }]);
    expect((await read('POST', '/signoffs', 'rep')).status).toBe(409);
    expect((await read('GET', '/signoffs', 'otherRep')).colleges).toMatchObject([{ id: 2, signedBy: null }]);

    const unsigned = async () => (await read('GET', '/checks', 'officer')).gaps
      .find((gap) => gap.id === 'unsigned-colleges')?.examples.length ?? 0;
    const before = await unsigned();
    const reset = await read('DELETE', '/signoffs/1', 'officer');
    expect(reset.colleges.find((college) => college.id === 1).signedBy).toBeNull();
    expect(await unsigned()).toBe(before + 1);
  });

  it('slows down password guessing', async () => {
    await load('base');
    const guess = () => request('POST', '/users/login', { body: { username: 'parity_st', password: 'wrong-guess' } });
    for (let i = 0; i < 10; i += 1) expect((await guess()).status).toBe(401);
    expect((await guess()).status).toBe(429);
    // The same account under another spelling is still locked.
    for (const username of ['PARITY_ST', 'parity_st ']) {
      const again = await request('POST', '/users/login', { body: { username, password: PASSWORD } });
      expect(again.status, username).toBe(429);
    }
  });
});
