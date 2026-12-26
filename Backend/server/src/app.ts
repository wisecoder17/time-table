import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { sessionIdentity, type Authenticate } from './auth/session.js';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { algorithmRoutes } from './modules/algorithm/routes.js';
import { collegeRoutes } from './modules/colleges/routes.js';
import { courseRoutes } from './modules/courses/routes.js';
import { departmentRoutes } from './modules/departments/routes.js';
import { programRoutes } from './modules/programs/routes.js';
import { staffRoutes } from './modules/staff/routes.js';
import { studentRoutes } from './modules/students/routes.js';
import { venueRoutes } from './modules/venues/routes.js';
import { requestRoutes } from './modules/requests/routes.js';
import { lockRoutes } from './modules/lock/routes.js';
import { timetableRoutes } from './modules/timetable/routes.js';
import { checkRoutes } from './modules/checks/routes.js';
import { signoffRoutes } from './modules/signoff/routes.js';
import { auditRoutes } from './modules/audit/routes.js';
import { constraintRoutes } from './modules/constraints/routes.js';
import { periodRoutes } from './modules/periods/routes.js';
import { registrationRoutes } from './modules/registrations/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { userRoutes } from './modules/users/routes.js';
import { registerCors } from './plugins/cors.js';
import { unreadable } from './plugins/body.js';
import { registerErrors } from './plugins/errors.js';
import { registerAccess } from './plugins/permissions.js';

export function buildApp(
  db: Db, config: Pick<Config, 'frontendOrigin'>, authenticate: Authenticate = sessionIdentity,
) {
  // A web server on this machine may forward requests; only it is believed about
  // the visitor's address, which the sign-in throttle uses.
  const app = Fastify({ logger: { level: 'warn' }, genReqId: () => randomUUID(), trustProxy: '127.0.0.1' });

  // Only JSON is accepted. Deletes may send the JSON type with nothing after it.
  app.removeContentTypeParser(['application/json', 'text/plain']);
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, payload, done) => {
    const text = String(payload);
    if (text.trim() === '') return done(null, undefined);
    try {
      done(null, JSON.parse(text));
    } catch {
      done(unreadable(), undefined);
    }
  });

  registerCors(app, config.frontendOrigin);
  registerErrors(app, db);
  registerAccess(app, db, authenticate);

  // Clients expect exactly these two content types.
  app.addHook('onSend', async (_request, reply, payload) => {
    const type = reply.getHeader('content-type');
    if (typeof type !== 'string') return payload;
    if (type.startsWith('application/json')) reply.header('content-type', 'application/json');
    else if (type.startsWith('text/plain')) reply.header('content-type', 'text/plain;charset=UTF-8');
    return payload;
  });

  for (const routes of [
    collegeRoutes, departmentRoutes, programRoutes, courseRoutes, studentRoutes, staffRoutes,
    venueRoutes, requestRoutes, lockRoutes, auditRoutes, timetableRoutes, checkRoutes, signoffRoutes, registrationRoutes, constraintRoutes, settingsRoutes, periodRoutes, algorithmRoutes,
  ]) routes(app, db);
  userRoutes(app, db, config.frontendOrigin.startsWith('https:'));

  return app;
}
