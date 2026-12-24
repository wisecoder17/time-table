// One entry per route. Each is expanded into: the valid request by every actor,
// the generic bad and missing inputs, and the route's own extra cases.
import { PASSWORD, JAVA_HASH } from './seed.mjs';

export const ACTORS = {
  AD: 'parity_ad', CR: 'parity_cr', DR: 'parity_dr', ST: 'parity_st',
  none: null, unknown: 'parity_nobody',
};

const centre = { code: 'NEW', name: 'New College', type: 1, state: 'Testshire', zoneCount: 1 };
const dept = (centreId = 1) => ({ code: 'NEW', name: 'New Studies', centre: { id: centreId } });
const course = { code: 'NEW101', title: 'New Course', unit: 3, semester: 1, enrollmentCount: 5 };
const program = (deptId = 1, centreId = 1) => ({
  name: 'New Programme', code: 'NPR', nameCode: 'New Programme (NPR)', duration: 4, totalCompulsoryUnits: 90,
  totalRequiredUnits: 120, minElectiveUnits: 9, entryRequirements: 'None', newCodeId: 2, coordinatorId: 1,
  department: { id: deptId, centre: { id: centreId } }, centre: { id: centreId },
});
const student = (collegeId = 1, deptId = 1) => ({
  matricNo: 'PAR-0009', fullName: 'Student New', programme: 'BSc Parity', level: 100,
  departmentCode: 'PST', college: { id: collegeId }, department: { id: deptId },
});
const staff = (collegeId = 1) => ({
  staffId: 'PS009', title: 'Ms', surname: 'Newhire', firstname: 'Sam', middlename: 'T', shortName: 'S Newhire',
  statusId: 1, inUse: 1, dutyCount: 0, college: { id: collegeId },
});
const venue = (centreId = 1) => ({
  venueCode: 'PNEW', name: 'New Hall', capacity: 60, actualCapacity: 50, type: 1, preference: 3, inUse: 1,
  centre: { id: centreId },
});
const registration = (matricNo = 'PAR-0001', code = 'PAR201') => ({
  student: { matricNo }, course: { code }, session: '2030/2031', semester: 1, level: 100,
});
const semester = (matricNo = 'PAR-0001') => ({ student: { matricNo }, session: '2031/2032', semester: 2, level: 200 });
const newUser = { username: 'parity_new', password: PASSWORD, role: { id: 3 }, college: { id: 1 }, department: { id: 1 }, email: 'new@example.test' };
const login = (username, password = PASSWORD) => ({ method: 'POST', path: '/users/login', body: { username, password }, actor: null });
const get = (path) => ({ method: 'GET', path, actor: ACTORS.AD });
const settings = {
  description: 'New settings', daysPerWeek: 6, periodsPerDay: 2, semester: 2, session: '2031/2032',
  startDate: '2032-03-03', endDate: '2032-03-16', examCategory: 1, campusType: 1, examLevel: '300', examWeeks: 3,
};
const rules = {
  name: 'New rules', periodIncE: 'PAR101(1,2)', periodExcE: 'PAR201(3)', venueIncE: 'PAR101(PH1)', venueExcE: 'PAR201(PH2)',
  periodIncV: 'PH1(1)', periodExcV: 'PH2(2)', examWAftE: 'PAR101(PAR201)', examWCoinE: 'PAR101(PAR201)',
  examExcE: 'PAR101(PAR201)', frontLE: 'PAR101', staffOmit: 'PS001', staffPeriodExcl: 'PS002(1,2)',
};
const output = {
  invigilatorRatio: 40, invigilatorSpecialRatio: 20, venueAlg: 2, venueAlgOrder: 2, mixExams: 0, moreSpace: 1,
  leFullyInV: 0, useHalfVenue: 1, selectStaffRandom: 0, useStaffIds: 1, updateStaffDuty: 0, skipWeek: 1,
  genSittingArr: 1, saveFile: 0, saveToDb: 0,
};

const scoped = (label, changes) => ['AD', 'CR', 'DR', 'ST'].map((role) => ({ name: `${label} as ${role}`, actor: ACTORS[role], ...changes }));
const outside = (changes) => ['CR', 'DR', 'ST'].map((role) => ({ name: `semester table present, outside own scope as ${role}`, actor: ACTORS[role], ...changes }));

// `other` is the same request aimed at a college or department the CR, DR and ST do not belong to.
export const ROUTES = [
  // centre and college are two paths to one controller
  ...['centre', 'college'].flatMap((base) => [
    { route: `POST /${base}/post`, path: `/${base}/post`, body: centre, extra: [
      { name: 'no zoneCount', body: { code: 'NZ', name: 'No Zones' } },
      { name: 'duplicate code', body: { ...centre, code: 'PC1' } },
      { name: 'blank code', body: { ...centre, code: '' } },
    ] },
    { route: `PUT /${base}/update/{id}`, path: `/${base}/update/1`, body: { name: 'Renamed College' }, extra: [
      { name: 'code taken', body: { code: 'PC2' } },
    ] },
    { route: `GET /${base}/get`, path: `/${base}/get` },
    { route: `DELETE /${base}/delete/{id}`, path: `/${base}/delete/3`, extra: [
      { name: 'college with staff, venue and students', path: `/${base}/delete/2` },
      { name: 'college with everything', path: `/${base}/delete/1` },
    ] },
  ]),

  { route: 'POST /course/done', path: '/course/done', body: course, extra: [
    { name: 'duplicate code', body: { ...course, code: 'PAR101' } },
    { name: 'duplicate code in lower case', body: { ...course, code: 'par101' } },
    { name: 'duplicate code with trailing space', body: { ...course, code: 'PAR101 ' } },
    { name: 'duplicate code with leading space', body: { ...course, code: ' PAR101' } },
    { name: 'duplicate code with inner space', body: { ...course, code: 'PAR 101' } },
  ] },
  { route: 'GET /course/get', path: '/course/get' },
  { route: 'PUT /course/update/{id}', path: '/course/update/PAR101', body: { title: 'Renamed Course' } },
  { route: 'DELETE /course/delete/{id}', path: '/course/delete/PAR101' },

  { route: 'POST /department/post', path: '/department/post', body: dept(1), other: { body: dept(2) }, extra: [
    { name: 'duplicate code', body: { ...dept(1), code: 'PST' } },
    { name: 'unknown centre', body: dept(99) },
    { name: 'CR supplies the id of another college department', actor: ACTORS.CR, body: { ...dept(1), id: 2 } },
  ] },
  { route: 'PUT /department/update/{id}', path: '/department/update/1', body: { name: 'Renamed Studies' }, other: { path: '/department/update/2' }, extra: [
    { name: 'move to other centre', body: { centre: { id: 2 } } },
    { name: 'CR moves own department to another centre', actor: ACTORS.CR, body: { centre: { id: 2 } } },
  ] },
  { route: 'GET /department/get', path: '/department/get' },
  { route: 'DELETE /department/delete/{id}', path: '/department/delete/1', other: { path: '/department/delete/2' } },

  { route: 'POST /program/post', path: '/program/post', body: program(), other: { body: program(2, 2) }, extra: [
    { name: 'department without centre', body: { name: 'Bare', department: { id: 1 } } },
    { name: 'CR supplies the id of another college programme', actor: ACTORS.CR, body: { ...program(1, 1), id: 2 } },
  ] },
  { route: 'PUT /program/update/{id}', path: '/program/update/1', body: program(), other: { path: '/program/update/2', body: program(2, 2) }, extra: [
    { name: 'name only clears the rest', body: { name: 'Only Name', department: { id: 1, centre: { id: 1 } } } },
    { name: 'CR moves own programme to another college', actor: ACTORS.CR, body: program(2, 2) },
  ] },
  { route: 'GET /program/get', path: '/program/get' },
  { route: 'DELETE /program/delete/{id}', path: '/program/delete/1', other: { path: '/program/delete/2' } },

  { route: 'POST /registration/post', path: '/registration/post', body: registration(), other: { body: registration('PAR-0002') }, extra: [
    { name: 'ids named id', body: { ...registration(), student: { id: 'PAR-0001' }, course: { id: 'PAR201' } } },
    { name: 'with internal reference', body: { ...registration(), internalReferenceId: 7 } },
    { name: 'duplicate', body: { ...registration('PAR-0001', 'PAR101'), internalReferenceId: 1 } },
    { name: 'semester 3', body: { ...registration(), semester: 3 } },
    { name: 'semester table present', fixture: 'semtable', body: { ...registration(), internalReferenceId: 7 } },
    { name: 'semester table present, no internal reference', fixture: 'semtable' },
    { name: 'semester table present, duplicate', fixture: 'semtable', body: { ...registration('PAR-0001', 'PAR101'), internalReferenceId: 7 } },
    { name: 'not enrolled for semester', fixture: 'semtable', body: { ...registration(), internalReferenceId: 7, semester: 2 } },
  ] },
  { route: 'PUT /registration/update/{id}', path: '/registration/update/1', body: { session: '2031/2032', semester: 2 }, extra: [
    ...scoped('semester table present', { fixture: 'semtable', body: { session: '2030/2031', semester: 1 } }),
    ...outside({ fixture: 'semtable', path: '/registration/update/2', body: { session: '2030/2031', semester: 1 } }),
    { name: 'semester table present, not enrolled', fixture: 'semtable' },
    { name: 'semester table present, invalid semester', fixture: 'semtable', body: { session: '2030/2031', semester: 3 } },
    { name: 'semester table present, unknown id', fixture: 'semtable', path: '/registration/update/999999' },
  ] },
  { route: 'GET /registration/get', path: '/registration/get' },
  { route: 'DELETE /registration/delete/{id}', path: '/registration/delete/1', extra: [
    ...outside({ fixture: 'semtable', path: '/registration/delete/2' }),
  ] },

  { route: 'GET /student/get', path: '/student/get' },
  { route: 'POST /student/post', path: '/student/post', body: student(), other: { body: student(2, 2) }, extra: [
    { name: 'duplicate matric', body: { ...student(), matricNo: 'PAR-0001' } },
    { name: 'no departmentCode', body: { ...student(), departmentCode: undefined } },
    { name: 'CR reuses the matric number of another college student', actor: ACTORS.CR, body: { ...student(), matricNo: 'PAR-0002' } },
  ] },
  { route: 'PUT /student/update/{id}', path: '/student/update/PAR-0001', body: { fullName: 'Renamed Student', level: 200 }, other: { path: '/student/update/PAR-0002' }, extra: [
    { name: 'matric with slash encoded', path: '/student/update/PAR%2F0003' },
    { name: 'matric with slash raw', path: '/student/update/PAR/0003' },
    { name: 'CR moves own student to another college', actor: ACTORS.CR, body: { college: { id: 2 }, department: { id: 2 } } },
  ] },
  { route: 'DELETE /student/delete/{id}', path: '/student/delete/PAR-0001', other: { path: '/student/delete/PAR-0002' }, extra: [
    { name: 'matric with slash encoded', path: '/student/delete/PAR%2F0003' },
    { name: 'matric with slash raw', path: '/student/delete/PAR/0003' },
  ] },

  { route: 'POST /sem/reg', path: '/sem/reg', body: semester(), other: { body: semester('PAR-0002') }, extra: [
    { name: 'semester table present, duplicate', fixture: 'semtable', body: { ...semester(), session: '2030/2031', semester: 1 } },
  ] },
  { route: 'PUT /sem/update/{id}', path: '/sem/update/1', body: { session: '2031/2032', semester: 2, level: 200 }, extra: [
    ...outside({ fixture: 'semtable', path: '/sem/update/2' }),
    { name: 'semester table present, unknown id', fixture: 'semtable', path: '/sem/update/999999' },
  ] },
  { route: 'GET /sem/get', path: '/sem/get' },
  { route: 'DELETE /sem/delete/{id}', path: '/sem/delete/1', extra: [
    ...outside({ fixture: 'semtable', path: '/sem/delete/2' }),
    { name: 'semester table present, unknown id', fixture: 'semtable', path: '/sem/delete/999999' },
  ] },

  { route: 'POST /staff/post', path: '/staff/post', body: staff(1), other: { body: staff(2) }, extra: [
    { name: 'duplicate staffId', body: { ...staff(1), staffId: 'PS001' } },
    { name: 'no shortName', body: { ...staff(1), shortName: undefined } },
    { name: 'inUse as boolean', body: { ...staff(1), inUse: true } },
    { name: 'CR supplies the id of another college staff', actor: ACTORS.CR, body: { ...staff(1), id: 2 } },
  ] },
  { route: 'PUT /staff/update/{id}', path: '/staff/update/1', body: { surname: 'Renamed' }, other: { path: '/staff/update/2' }, extra: [
    { name: 'CR moves own staff to another college', actor: ACTORS.CR, body: { college: { id: 2 } } },
  ] },
  { route: 'GET /staff/get', path: '/staff/get' },
  { route: 'DELETE /staff/delete/{id}', path: '/staff/delete/1', other: { path: '/staff/delete/2' } },

  { route: 'POST /venue/post', path: '/venue/post', body: venue(1), other: { body: venue(2) }, extra: [
    { name: 'duplicate code', body: { ...venue(1), venueCode: 'PH1' } },
    { name: 'inUse as boolean', body: { ...venue(1), inUse: true } },
    { name: 'CR supplies the id of another college venue', actor: ACTORS.CR, body: { ...venue(1), id: 2 } },
    { name: 'unknown field', body: { ...venue(1), notAField: 'x' } },
  ] },
  { route: 'PUT /venue/update/{id}', path: '/venue/update/1', body: { name: 'Renamed Hall', capacity: 110 }, other: { path: '/venue/update/2' }, extra: [
    { name: 'null capacity keeps old', body: { capacity: null } },
    { name: 'CR moves own venue to another college', actor: ACTORS.CR, body: { centre: { id: 2 } } },
  ] },
  { route: 'GET /venue/get', path: '/venue/get' },
  { route: 'DELETE /venue/delete/{id}', path: '/venue/delete/1', other: { path: '/venue/delete/2' } },

  { route: 'POST /constraint/add', path: '/constraint/add', body: rules, extra: [
    { name: 'id is ignored', body: { ...rules, id: 1 } },
    { name: 'blank name', body: { ...rules, name: '' } },
    { name: 'save then latest', then: [get('/constraint/get/latest')] },
    { name: 'field over column width', body: { periodIncE: 'x'.repeat(501) } },
  ] },
  { route: 'GET /constraint/get/latest', path: '/constraint/get/latest' },
  { route: 'GET /constraint/history', path: '/constraint/history' },

  { route: 'POST /examtab/post', path: '/examtab/post', body: { schedulePolicy: 2, maxExaml: 4, minExaml: 1 }, extra: [
    { name: 'save then read', then: [get('/examtab/get')] },
  ] },
  { route: 'GET /examtab/get', path: '/examtab/get' },

  { route: 'POST /optimization/save', path: '/optimization/save', body: { displayProgress: true, optTime: '20', optCycleCount: 7, examWeightTime: false, examWeightCycle: true }, extra: [
    { name: 'save then read', then: [get('/optimization/get')] },
  ] },
  { route: 'GET /optimization/get', path: '/optimization/get' },

  { route: 'POST /output/save', path: '/output/save', body: output, extra: [
    { name: 'save then read', then: [get('/output/get'), get('/output/history')] },
    { name: 'booleans for numbers', body: { mixExams: true } },
  ] },
  { route: 'GET /output/get', path: '/output/get' },
  { route: 'GET /output/history', path: '/output/history' },

  { route: 'GET /settings/general', path: '/settings/general' },
  { route: 'GET /settings/general/history', path: '/settings/general/history' },
  { route: 'POST /settings/general', path: '/settings/general', body: settings, extra: [
    { name: 'id is ignored', body: { ...settings, id: 1 } },
    { name: 'save then read', then: [get('/settings/general'), get('/api/periods/mapping')] },
    { name: 'date with offset', body: { ...settings, startDate: '2032-03-03T23:30:00+01:00', endDate: '2032-03-16T00:30:00+01:00' }, then: [get('/settings/general')] },
    { name: 'date as epoch millis', body: { ...settings, startDate: 1961625600000, endDate: 1962748800000 }, then: [get('/settings/general')] },
    { name: 'end before start', body: { ...settings, startDate: '2032-03-16', endDate: '2032-03-03' }, then: [get('/api/periods/mapping')] },
    { name: 'defaults', body: { startDate: '2032-03-03', endDate: '2032-03-04' } },
  ] },

  { route: 'GET /api/periods/mapping', path: '/api/periods/mapping', extra: [
    { name: 'by id', path: '/api/periods/mapping?settingsId=1' },
    { name: 'unknown id', path: '/api/periods/mapping?settingsId=99' },
  ] },
  { route: 'GET /api/periods/exclusions/active', path: '/api/periods/exclusions/active', extra: [
    { name: 'by id', path: '/api/periods/exclusions/active?settingsId=1' },
    { name: 'unknown id', path: '/api/periods/exclusions/active?settingsId=99' },
  ] },
  { route: 'POST /api/periods/exclusions', path: '/api/periods/exclusions?settingsId=1', body: { name: 'New set', excludedPeriods: [5, 4], setAsActive: true }, extra: [
    { name: 'inactive', body: { name: 'Quiet set', excludedPeriods: [], setAsActive: false } },
    { name: 'duplicate periods', body: { name: 'Dup', excludedPeriods: [4, 4] } },
    { name: 'negative period', body: { name: 'Neg', excludedPeriods: [-1] } },
    { name: 'unknown settings', path: '/api/periods/exclusions?settingsId=99' },
    { name: 'latest settings', path: '/api/periods/exclusions' },
    { name: 'save then read', then: [get('/api/periods/exclusions/active'), get('/api/periods/exclusions/history')] },
  ] },
  { route: 'GET /api/periods/exclusions/history', path: '/api/periods/exclusions/history', extra: [
    { name: 'by id', path: '/api/periods/exclusions/history?settingsId=1' },
  ] },
  { route: 'PUT /api/periods/exclusions/{id}/activate', path: '/api/periods/exclusions/2/activate' },

  { route: 'POST /algorithm/trigger', path: '/algorithm/trigger', extra: [
    { name: 'unknown settings', path: '/algorithm/trigger?generalSettingsId=99' },
    { name: 'non-numeric id', path: '/algorithm/trigger?generalSettingsId=abc' },
    { name: 'query username wins', path: '/algorithm/trigger?generalSettingsId=99&username=parity_ad', actor: ACTORS.ST },
  ] },

  { route: 'POST /users/register', path: '/users/register', body: newUser, other: { body: { ...newUser, college: { id: 2 }, department: { id: 2 } } }, extra: [
    { name: 'register then login', then: [login('parity_new')] },
    { name: 'first user needs no rights', fixture: 'empty', actor: null, body: { username: 'parity_first', password: PASSWORD, role: { id: 1 } } },
    { name: 'duplicate username', body: { ...newUser, username: 'parity_ad' } },
    { name: 'caller supplied hash is stored', body: { ...newUser, password: JAVA_HASH }, then: [login('parity_new')] },
    { name: 'made-up hash prefix', body: { ...newUser, password: '$2a$not-a-hash' }, then: [login('parity_new', '$2a$not-a-hash')] },
    { name: 'no password', body: { ...newUser, password: undefined } },
    { name: 'no role', body: { ...newUser, role: undefined } },
    { name: 'CR creates an admin', actor: ACTORS.CR, body: { ...newUser, role: { id: 1 } } },
    { name: 'CR supplies the id of the admin account', actor: ACTORS.CR, body: { ...newUser, id: 1 }, then: [login('parity_new'), login('parity_ad')] },
  ] },
  { route: 'GET /users/all', path: '/users/all' },
  { route: 'GET /users/{username}', path: '/users/parity_cr', extra: [{ name: 'unknown username', path: '/users/parity_nobody' }] },
  { route: 'POST /users/login', path: '/users/login', body: { username: 'parity_ad', password: PASSWORD }, extra: [
    { name: 'wrong password', body: { username: 'parity_ad', password: 'wrong' } },
    { name: 'unknown user', body: { username: 'parity_nobody', password: PASSWORD } },
    { name: 'stored plain text password', body: { username: 'parity_plain', password: PASSWORD } },
    { name: 'no password', body: { username: 'parity_ad' } },
    { name: 'username in other case', body: { username: 'PARITY_AD', password: PASSWORD } },
  ] },
];

const BAD_BODIES = [
  ['empty object', {}],
  ['no body', undefined],
  ['malformed json', '{"name":'],
  ['array body', []],
];

/** The flat list of cases, grouped by the first path segment. */
export function cases() {
  const out = [];
  for (const entry of ROUTES) {
    const [method] = entry.route.split(' ');
    const base = { method, path: entry.path, body: entry.body, fixture: 'base' };
    const add = (name, changes) => out.push({ ...base, ...changes, route: entry.route, name: `${entry.route} | ${name}` });

    for (const [role, actor] of Object.entries(ACTORS)) add(`valid as ${role}`, { actor });
    if (entry.other) {
      for (const role of ['CR', 'DR', 'ST']) add(`outside own scope as ${role}`, { ...entry.other, actor: ACTORS[role] });
    }
    add('no header, a user named admin exists', { actor: null, fixture: 'admin' });
    if (method === 'GET') {
      add('empty database, no header', { actor: null, fixture: 'empty' });
      add('empty database as named admin', { actor: 'admin', fixture: 'empty' });
      add('username query overrides header', { actor: ACTORS.ST, path: `${entry.path}?username=${ACTORS.AD}` });
    }
    if (method !== 'GET') {
      add('username query names the admin, header a student', {
        actor: ACTORS.ST, path: `${entry.path}${entry.path.includes('?') ? '&' : '?'}username=${ACTORS.AD}`,
      });
    }
    if (entry.route.includes('{id}')) {
      add('unknown id', { actor: ACTORS.AD, path: entry.path.replace(/\/[^/]+(\/activate)?$/, '/999999$1') });
      add('non-numeric id', { actor: ACTORS.AD, path: entry.path.replace(/\/[^/]+(\/activate)?$/, '/abc$1') });
    }
    if (entry.body) {
      for (const [name, body] of BAD_BODIES) add(name, { actor: ACTORS.AD, body });
    }
    for (const extra of entry.extra ?? []) {
      const { name, ...changes } = extra;
      add(name, { actor: ACTORS.AD, ...changes });
    }
    if (entry.route.startsWith('GET /sem') || entry.route.includes(' /sem/')) {
      for (const role of ['AD', 'CR', 'DR', 'ST']) add(`semester table present as ${role}`, { actor: ACTORS[role], fixture: 'semtable' });
    }
  }
  out.push(
    { route: 'other', name: 'unknown url', method: 'GET', path: '/nope', actor: ACTORS.AD, fixture: 'base' },
    { route: 'other', name: 'wrong method', method: 'PATCH', path: '/course/get', actor: ACTORS.AD, fixture: 'base' },
    { route: 'other', name: 'wrong content type', method: 'POST', path: '/course/done', body: 'code=X', headers: { 'Content-Type': 'text/plain' }, actor: ACTORS.AD, fixture: 'base' },
    { route: 'other', name: 'preflight from the frontend', method: 'OPTIONS', path: '/course/done', actor: null, fixture: 'base', headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-actor-username' } },
    { route: 'other', name: 'request from another origin', method: 'GET', path: '/course/get', actor: null, fixture: 'base', headers: { Origin: 'http://elsewhere.test' } },
  );
  return out;
}

export function groupOf(testCase) {
  if (testCase.route === 'other') return 'other';
  const [, path] = testCase.route.split(' ');
  return path.split('/')[1] === 'college' ? 'centre' : path.split('/')[1] === 'api' ? 'periods' : path.split('/')[1];
}
