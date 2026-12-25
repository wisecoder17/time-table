import Fastify from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { constraintRoutes } from './modules/constraints/routes.js';
import { periodRoutes } from './modules/periods/routes.js';
import { registrationRoutes } from './modules/registrations/routes.js';
import { registryRoutes } from './modules/registry/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { userRoutes } from './modules/users/routes.js';
import { registerCors } from './plugins/cors.js';
import { registerErrors } from './plugins/errors.js';

export function buildApp(db: Db, config: Pick<Config, 'frontendOrigin'>) {
  const app = Fastify({ logger: { level: 'warn' } });

  registerCors(app, config.frontendOrigin);
  registerErrors(app);

  // Clients and the recorded behaviour expect no charset on JSON.
  app.addHook('onSend', async (_request, reply, payload) => {
    const type = reply.getHeader('content-type');
    if (typeof type === 'string' && type.startsWith('application/json')) reply.header('content-type', 'application/json');
    return payload;
  });

  for (const routes of [
    userRoutes, registryRoutes, registrationRoutes, constraintRoutes, settingsRoutes, periodRoutes,
  ]) routes(app, db);

  return app;
}
