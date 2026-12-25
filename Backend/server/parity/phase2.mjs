// Differences that come with sign-in and the access table. Applied after the
// other exceptions: a refused request never reaches the older behaviour.
import { readFileSync } from 'node:fs';
import { RIGHTS, routeOf } from './permissions.mjs';

// The accounts in seed.mjs. The administrator is also the exam officer.
export const HELD = {
  parity_ad: ['AD', 'EO'], parity_cr: ['CR'], parity_dr: ['DR'], parity_st: ['ST'], parity_plain: ['ST'],
};
const NOW = '<now 9999-99-99T99:99:99.f 1h>';
const COLLEGE_ONE = ['PAR-0001', 'PAR/0003'];

const refusal = (status, testCase, recorded) => ({
  status,
  contentType: 'application/json',
  body: {
    errorCode: status === 401 ? 'UNAUTHENTICATED' : 'ACCESS_DENIED',
    message: status === 401 ? 'Please sign in to continue.' : 'You do not have permission to access/modify data in this scope.',
    details: null,
    timestamp: recorded.body?.timestamp ?? NOW,
    path: testCase.path.split('?')[0],
  },
  ...(recorded.cors ? { cors: { ...recorded.cors, 'access-control-allow-credentials': 'true' } } : {}),
});

/** 401, 403, or null when the access table lets the request through. */
export function refusalFor(testCase) {
  const route = routeOf(testCase);
  if (!route || RIGHTS[route] === null) return null;
  // Another site is turned away before anyone asks who is calling.
  const origin = testCase.headers?.Origin;
  if (origin && origin !== 'http://localhost:3000') return null;
  // With no accounts at all, only the first registration is possible.
  if (testCase.fixture === 'empty') return route === 'POST /users/register' ? null : 401;
  const held = HELD[testCase.actor] ?? (testCase.actor === 'admin' ? ['AD'] : null);
  if (!held) return 401;
  if (!held.some((role) => RIGHTS[route].includes(role))) return 403;
  if (route === 'GET /users/{username}' && !held.includes('AD')) {
    const wanted = decodeURIComponent(testCase.path.split('?')[0].split('/').pop());
    const own = wanted === testCase.actor;
    // The rep's college holds every seeded account but the administrator.
    const inCollege = held.includes('CR') && ['parity_cr', 'parity_dr', 'parity_st', 'parity_plain'].includes(wanted);
    if (!own && !inCollege) return 403;
  }
  return null;
}

/** Who now sees less of a list: the college rep, the department rep, and a lecturer. */
const ownStudents = (row) => COLLEGE_ONE.includes(row.studentId);
const narrowed = {
  'GET /users/all': { parity_cr: (row) => row.collegeId === 1 },
  'GET /registration/get': { parity_cr: ownStudents, parity_dr: ownStudents },
  'GET /sem/get': { parity_cr: ownStudents, parity_dr: ownStudents },
  // The seeded lecturer account is linked to no staff record.
  'GET /staff/get': { parity_st: () => false, parity_plain: () => false },
};
const narrowing = (c) => narrowed[routeOf(c)]?.[c.actor];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Later steps of a case still run; a sign-in to an account that was never made fails.
const refuse = (value, c) => ({
  responses: [
    refusal(refusalFor(c), c, value.responses[0]),
    ...value.responses.slice(1).map((later, i) =>
      c.then[i].body?.username === 'parity_new'
        ? { status: 401, contentType: 'text/plain;charset=UTF-8', body: 'Invalid username or password' }
        : later),
  ],
  rows: {},
});

const invalid = (c, recorded, message) => ({
  status: 400,
  contentType: 'application/json',
  body: {
    errorCode: 'INVALID_ARGUMENT', message, details: null,
    timestamp: recorded.body?.timestamp ?? NOW, path: c.path,
  },
});

// The read lives in another group's recording.
const periodReads = () => JSON.parse(readFileSync(new URL('./recordings/periods.json', import.meta.url), 'utf8'));

export const PHASE_2 = [
  {
    id: 'D1 a blank college code is refused',
    match: (c) => /^POST \/(centre|college)\/post \| blank code$/.test(c.name),
    expect: (value, c) => ({ responses: [invalid(c, value.responses[0], 'The code must not be empty.')], rows: {} }),
  },
  {
    id: 'D2 an exam end date before the start date is refused',
    match: (c) => c.name === 'POST /settings/general | end before start',
    // The calendar read afterwards is the one that was there already.
    expect: (value, c) => ({
      responses: [
        invalid(c, value.responses[0], 'The exam end date is before the start date.'),
        periodReads()['GET /api/periods/mapping | valid as AD'].responses[0],
      ],
      rows: {},
    }),
  },
  {
    id: 'C1 nothing without sign-in, and only what the role allows',
    match: (c, value) => refusalFor(c) !== null && !same(value, refuse(value, c)),
    // Later steps of a case still run; a sign-in to an account that was never made fails.
    expect: (value, c) => refuse(value, c),
  },
  {
    id: 'C2 lists show only what the role reaches',
    match: (c, value) => {
      const keep = narrowing(c);
      return Boolean(keep) && value.responses[0].status === 200
        && !same(value.responses[0].body, value.responses[0].body.filter(keep));
    },
    expect: (value, c) => {
      const [first, ...rest] = value.responses;
      return { ...value, responses: [{ ...first, body: first.body.filter(narrowing(c)) }, ...rest] };
    },
  },
  {
    id: 'C3 the browser may send its sign-in cookie',
    match: (c, value) => {
      const cors = value.responses[0].cors;
      return Boolean(cors?.['access-control-allow-origin']) && !cors['access-control-allow-credentials'];
    },
    expect: (value) => {
      const [first, ...rest] = value.responses;
      return {
        ...value,
        responses: [{ ...first, cors: { ...first.cors, 'access-control-allow-credentials': 'true' } }, ...rest],
      };
    },
  },
];
