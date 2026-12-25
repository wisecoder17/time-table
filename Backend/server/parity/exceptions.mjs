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

const error = (status, path, text = PLAIN[status]) => (recorded) => ({
  ...recorded,
  responses: [reply(status, path ?? recorded.responses[0].body.path, text, recorded.responses[0].body.timestamp ?? NOW)],
});

// Reads whose answer depends on who is asking.
const SCOPED = ['GET /department/get', 'GET /student/get', 'GET /staff/get', 'GET /constraint/history'];
const sibling = (role) => (_recorded, testCase, recordedCase) => recordedCase(`${testCase.route} | valid as ${role}`);
const named = (name) => (testCase) => testCase.name === name;
const login = (label) => named(`POST /users/login | ${label}`);

export const EXCEPTIONS = [
  { id: 'B1', match: (c) => SCOPED.includes(c.route) && c.name.endsWith('| username query overrides header'), expect: sibling('ST') },
  { id: 'B2', match: (c) => SCOPED.includes(c.route) && c.name.endsWith('| no header, a user named admin exists'), expect: sibling('none') },
  { id: 'A1', match: (c) => c.route === 'GET /sem/get' && c.fixture !== 'semtable', expect: error(500) },
  { id: 'A3 url', match: named('unknown url'), expect: error(404) },
  { id: 'A3 method', match: named('wrong method'), expect: error(405) },
  { id: 'A3 type', match: named('wrong content type'), expect: error(415) },
  ...['no body', 'malformed json', 'array body'].map((label) => ({ id: `A3 login ${label}`, match: login(label), expect: error(400) })),
  {
    id: 'A3 login no password',
    match: login('no password'),
    expect: error(400, '/users/login', ['BAD_REQUEST', 'A password is required.']),
  },
];
