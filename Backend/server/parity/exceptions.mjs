// Where the TypeScript API differs from the Java one on purpose. Applied only
// with PARITY_TARGET=ts; a replay against Java always expects the recordings.
// Every entry must match at least one case and change what is expected of it.
const PLAIN = {
  400: ['BAD_REQUEST', 'The request could not be read.'],
  404: ['NOT_FOUND', 'Not found.'],
  405: ['METHOD_NOT_ALLOWED', 'Method not allowed.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Content type not supported.'],
  500: ['INTERNAL_ERROR', 'Something went wrong on the server.'],
};

const reply = (status, path, [errorCode, message], timestamp) => ({
  status,
  contentType: 'application/json',
  body: { errorCode, message, details: null, timestamp, path },
});

const NOW = '<now 9999-99-99T99:99:99.f 1h>';

// Reads whose answer depends on who is asking.
const SCOPED = ['GET /department/get', 'GET /student/get', 'GET /staff/get', 'GET /constraint/history'];
const isRead = (testCase) => testCase.method === 'GET';
const named = (name) => (testCase) => testCase.name === name;
const ends = (testCase, label) => testCase.name.endsWith(`| ${label}`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Cases where the answer should be that of another recorded case of the same route. */
const actsAs = (label, role) => ({
  match: (c, value, recordedCase) =>
    (SCOPED.includes(c.route) || !isRead(c)) && c.route !== 'other' && ends(c, label)
    && !same(value, recordedCase(`${c.route} | valid as ${role}`)),
  expect: (_value, c, recordedCase) => recordedCase(`${c.route} | valid as ${role}`),
});

const refused = (message) => (recorded, testCase) => ({
  responses: [reply(403, testCase.path.split('?')[0], ['ACCESS_DENIED', message], recorded.responses[0].body.timestamp ?? NOW)],
  rows: {},
});
const OUT_OF_SCOPE = 'You do not have permission to access/modify data in this scope.';

// Internal error replies of the previous API, turned into a status and safe words.
const DEBUG = 'DIV-DEBUG: ';
const unreadable = [400, ['BAD_REQUEST', 'The request could not be read.']];
const missing = [400, ['BAD_REQUEST', 'A required field is missing.']];
const FAULTS = [
  [/^(Required request body|JSON parse error|Method parameter)/, () => unreadable],
  [/^Content-Type/, () => [415, PLAIN[415]]],
  [/^Request method/, () => [405, PLAIN[405]]],
  [/^No static resource/, () => [404, PLAIN[404]]],
  [/^ACCESS-DENIED|^Access Denied/, (text) => [403, ['ACCESS_DENIED', text]]],
  [/not found/, (text) => [404, ['NOT_FOUND', text]]],
  [/already exists|^BUSINESS-RULE/, (text) => [409, ['CONFLICT', text]]],
  [/Duplicate entry/, () => [409, ['CONFLICT', 'A record with that value already exists.']]],
  [/add or update a child row/, () => [400, ['BAD_REQUEST', 'A referenced record does not exist.']]],
  [/delete or update a parent row/, () => [409, ['CONFLICT', 'This college cannot be deleted: it still has students.']]],
  [/Data truncation/, () => [400, ['BAD_REQUEST', 'A value is too long or out of range.']]],
  [/^not-null property|must be manually assigned/, () => missing],
  [/./, () => [500, PLAIN[500]]],
];

const debugText = (response) =>
  typeof response.body?.message === 'string' && response.body.message.startsWith(DEBUG)
    ? response.body.message.slice(DEBUG.length)
    : null;

const safeError = (response) => {
  const text = debugText(response);
  if (text === null) return response;
  const [status, words] = FAULTS.find(([pattern]) => pattern.test(text))[1](text);
  return reply(status, response.body.path, words, response.body.timestamp);
};

// Activating a snapshot answered every failure with 400 and plain text.
const ACTIVATE = 'PUT /api/periods/exclusions/{id}/activate';
const activateError = (response, testCase) => {
  if (response.status !== 400 || typeof response.body !== 'string') return response;
  const path = testCase.path.split('?')[0];
  return response.body.includes('Snapshot not found')
    ? reply(404, path, ['NOT_FOUND', response.body], NOW)
    : reply(403, path, ['ACCESS_DENIED', response.body], NOW);
};

// A matric number containing "/" could not be edited or deleted at all.
const slashReply = (body, contentType) => [{ status: 200, contentType, body }];
const SLASH = {
  'PUT /student/update/{id}': () => ({
    responses: slashReply(
      { id: 'PAR/0003', matricNo: 'PAR/0003', fullName: 'Renamed Student', level: 200, departmentId: 1, collegeId: 1, programme: 'BSc Parity' },
      'application/json',
    ),
    rows: { student: { added: [], removed: [], changed: [{ key: 'PAR/0003', fields: { fulLname: ['Student Slash', 'Renamed Student'], level: [300, 200] } }] } },
  }),
  'DELETE /student/delete/{id}': () => ({
    responses: slashReply('Student deleted successfully', 'text/plain;charset=UTF-8'),
    rows: { student: { added: [], removed: ['PAR/0003'], changed: [] } },
  }),
};

export const EXCEPTIONS = [
  { id: 'B1', ...actsAs('username query overrides header', 'ST') },
  { id: 'B1 trigger', ...actsAs('query username wins', 'ST') },
  { id: 'B1 writes', ...actsAs('username query names the admin, header a student', 'ST') },
  { id: 'B2', ...actsAs('no header, a user named admin exists', 'none') },
  {
    id: 'B3',
    match: named('POST /users/register | CR creates an admin'),
    expect: refused('Only an administrator can create an administrator.'),
  },
  {
    // The hash-shaped password is now hashed, so it is the password that signs in.
    id: 'B4 made-up hash',
    match: named('POST /users/register | made-up hash prefix'),
    expect: (_value, _c, recordedCase) => recordedCase('POST /users/register | register then login'),
  },
  {
    id: 'B4 real hash',
    match: named('POST /users/register | caller supplied hash is stored'),
    expect: (value, _c, recordedCase) => ({
      ...value,
      responses: [value.responses[0], recordedCase('POST /users/register | made-up hash prefix').responses[1]],
    }),
  },
  {
    id: 'B5',
    match: (c) => /CR supplies the id of another college (programme|staff|venue|department)$/.test(c.name),
    expect: (_value, c, recordedCase) => recordedCase(`${c.route} | valid as CR`),
  },
  {
    id: 'B5 account',
    match: named('POST /users/register | CR supplies the id of the admin account'),
    expect: (_value, _c, recordedCase) => {
      const created = recordedCase('POST /users/register | valid as CR');
      const [, signIn] = recordedCase('POST /users/register | register then login').responses;
      const admin = recordedCase('POST /users/login | valid as AD').responses[0];
      return { ...created, responses: [created.responses[0], signIn, admin] };
    },
  },
  {
    id: 'B6',
    match: (c) => /CR moves own (department|programme|student|staff|venue) to another (centre|college)$/.test(c.name),
    expect: refused(OUT_OF_SCOPE),
  },
  {
    id: 'A1 to A4',
    match: (_c, value) => value.responses.some((response) => debugText(response) !== null),
    expect: (value) => ({ ...value, responses: value.responses.map(safeError) }),
  },
  {
    // College 1 also has accounts, so the reply names both.
    id: 'A4 both',
    match: (c) => /^DELETE \/(centre|college)\/delete\/\{id\} \| college with everything$/.test(c.name),
    expect: (value) => ({
      ...value,
      responses: value.responses.map((r) => ({
        ...r, body: { ...r.body, message: 'This college cannot be deleted: it still has students and user accounts.' },
      })),
    }),
  },
  {
    id: 'A2 and A3 activate',
    match: (c, value) => c.route === ACTIVATE && value.responses.some((r) => r.status === 400 && typeof r.body === 'string'),
    expect: (value, c) => ({ ...value, responses: value.responses.map((r) => activateError(r, c)) }),
  },
  {
    id: 'A3 login no password',
    match: named('POST /users/login | no password'),
    expect: (value) => ({
      ...value,
      responses: [reply(400, '/users/login', ['BAD_REQUEST', 'A password is required.'], NOW)],
    }),
  },
  {
    id: 'A5',
    match: (c) => c.route in SLASH && /matric with slash (encoded|raw)$/.test(c.name),
    expect: (_value, c) => SLASH[c.route](),
  },
  {
    id: 'A6',
    match: named('POST /student/post | no departmentCode'),
    expect: (_value, _c, recordedCase) => recordedCase('POST /student/post | valid as AD'),
  },
];
