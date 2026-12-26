// The plan's access table, written out by hand. It is deliberately not imported
// from the API, so that a wrong entry there shows up as a failure here.
const ANYONE = ['AD', 'EO', 'CR', 'DR', 'ST'];
const ADMIN = ['AD'];
const CYCLE = ['EO'];
const OFFICE = ['AD', 'EO'];
const OFFICE_AND_REP = ['AD', 'EO', 'CR'];
const STUDENT_READERS = ['AD', 'EO', 'CR', 'DR'];

const orgWrites = ['centre', 'college', 'department', 'program'].flatMap((name) => [
  [`POST /${name}/post`, ADMIN], [`PUT /${name}/update/{id}`, ADMIN], [`DELETE /${name}/delete/{id}`, ADMIN],
]);

export const RIGHTS = Object.fromEntries([
  ...orgWrites,
  ...['centre', 'college', 'department', 'program', 'course'].map((name) => [`GET /${name}/get`, ANYONE]),
  ['POST /course/done', OFFICE], ['PUT /course/update/{id}', OFFICE], ['DELETE /course/delete/{id}', OFFICE],
  ['GET /venue/get', OFFICE_AND_REP], ['POST /venue/post', OFFICE], ['PUT /venue/update/{id}', OFFICE],
  ['DELETE /venue/delete/{id}', OFFICE],
  ['GET /audit', OFFICE],
  ['GET /signoffs', OFFICE_AND_REP], ['POST /signoffs', ['CR']], ['DELETE /signoffs/{collegeId}', CYCLE],
  ['GET /checks', OFFICE], ['GET /runs', OFFICE], ['GET /runs/{id}/timetable', OFFICE], ['POST /runs/{id}/cancel', CYCLE],
  ['GET /data-lock', ANYONE], ['POST /data-lock', CYCLE],
  ['GET /requests', ANYONE], ['POST /requests', ['CR', 'DR', 'ST']], ['POST /requests/{id}/withdraw', ['CR', 'DR', 'ST']],
  ...['accept', 'decline', 'resolve'].map((step) => [`POST /requests/{id}/${step}`, OFFICE]),
  ['GET /student/get', STUDENT_READERS], ['POST /student/post', OFFICE_AND_REP],
  ['PUT /student/update/{id}', OFFICE_AND_REP], ['DELETE /student/delete/{id}', OFFICE],
  ['GET /staff/get', ANYONE], ['POST /staff/post', OFFICE_AND_REP], ['PUT /staff/update/{id}', OFFICE_AND_REP],
  ['DELETE /staff/delete/{id}', OFFICE],
  ['GET /registration/get', STUDENT_READERS], ['GET /sem/get', STUDENT_READERS],
  ['POST /registration/post', OFFICE_AND_REP], ['PUT /registration/update/{id}', OFFICE_AND_REP],
  ['DELETE /registration/delete/{id}', OFFICE_AND_REP], ['POST /sem/reg', OFFICE_AND_REP],
  ['PUT /sem/update/{id}', OFFICE_AND_REP], ['DELETE /sem/delete/{id}', OFFICE_AND_REP],
  ['GET /settings/general', ANYONE],
  ...['/constraint/get/latest', '/output/get', '/examtab/get', '/optimization/get',
    '/api/periods/mapping', '/api/periods/exclusions/active'].map((path) => [`GET ${path}`, OFFICE]),
  ...['/constraint/history', '/settings/general/history', '/output/history', '/api/periods/exclusions/history']
    .map((path) => [`GET ${path}`, OFFICE]),
  ...['/constraint/add', '/settings/general', '/output/save', '/examtab/post', '/optimization/save',
    '/api/periods/exclusions', '/algorithm/trigger'].map((path) => [`POST ${path}`, CYCLE]),
  ['PUT /api/periods/exclusions/{id}/activate', CYCLE],
  ['GET /users/all', ['AD', 'CR']], ['POST /users/register', ADMIN],
  // Own account, or a rep's college; checked separately.
  ['GET /users/{username}', ANYONE],
  ['POST /auth/password', ANYONE],
  ['PUT /users/{username}/password', ADMIN],
  ['PUT /users/{username}', ADMIN], ['PUT /users/{username}/status', ADMIN],
  ['POST /users/login', null],
]);

const ROUTES = Object.keys(RIGHTS).map((route) => {
  const [method, path] = route.split(' ');
  // Matric numbers may contain "/".
  const id = path.startsWith('/student/') ? '.+' : '[^/]+';
  const fixed = !path.includes('{');
  return { route, method, fixed, pattern: new RegExp(`^${path.replace(/\{\w+\}/g, id)}$`) };
}).sort((a, b) => Number(b.fixed) - Number(a.fixed));

/** The route a request lands on, or undefined for an unknown URL or method. */
export const routeOf = ({ method, path }) =>
  ROUTES.find((entry) => entry.method === method && entry.pattern.test(path.split('?')[0]))?.route;
