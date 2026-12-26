// The one table of who may do what. Every route names one of these; which
// records a college or department role reaches is decided in access.ts.
import type { FastifyInstance } from 'fastify';
import type { Authenticate } from '../auth/session.js';
import type { Db } from '../db/index.js';
import { lockState } from '../modules/lock/routes.js';
import { universityWide } from './access.js';
import { loadActor } from './actor.js';
import { ApiError, denied } from './errors.js';

const PERMISSIONS = {
  /** No sign-in needed. */
  public: null,
  /** Anyone signed in. */
  'signed-in': 'any',
  'users.read': ['AD', 'CR'],
  'users.manage': ['AD'],
  /** An exam officer is shown the timetable setup records only. */
  'audit.read': ['AD', 'EO'],
  'org.write': ['AD'],
  'venues.read': ['AD', 'EO', 'CR'],
  'venues.write': ['AD', 'EO'],
  'courses.write': ['AD', 'EO'],
  /** Suggested changes and reports. Requesters see their own. */
  'requests.read': ['AD', 'EO', 'CR', 'DR', 'ST'],
  'requests.submit': ['CR', 'DR', 'ST'],
  'requests.decide': ['AD', 'EO'],
  'students.read': ['AD', 'EO', 'CR', 'DR'],
  'students.write': ['AD', 'EO', 'CR'],
  'students.delete': ['AD', 'EO'],
  'staff.read': ['AD', 'EO', 'CR', 'DR', 'ST'],
  'staff.write': ['AD', 'EO', 'CR'],
  'staff.delete': ['AD', 'EO'],
  /** A college rep confirms their own college; the officer and administrator see all. */
  'signoff.read': ['AD', 'EO', 'CR'],
  'signoff.write': ['CR'],
  /** Scheduling rules, exam and output settings, excluded periods. */
  'cycle.read': ['AD', 'EO'],
  'cycle.history': ['AD', 'EO'],
  'cycle.write': ['EO'],
} as const;

export type Permission = keyof typeof PERMISSIONS;

/** What a college rep can no longer change once the data is locked. */
const LOCKABLE: readonly Permission[] = ['students.write', 'staff.write'];

declare module 'fastify' {
  interface FastifyContextConfig {
    permission?: Permission;
    /** Open to anyone while there are no accounts at all, to set up an installation. */
    firstAccount?: boolean;
  }
  interface FastifyRequest {
    csrfToken?: string;
  }
}

/** Route options naming the permission a route needs. */
export const allow = (permission: Permission) => ({ config: { permission } });

export function registerAccess(app: FastifyInstance, db: Db, authenticate: Authenticate) {
  app.decorateRequest('actor', null);

  app.addHook('onRoute', (route) => {
    if (!route.config?.permission) throw new Error(`Route ${route.method} ${route.url} names no permission`);
  });

  // Runs before the body is read, so an unknown caller learns nothing about the input rules.
  app.addHook('onRequest', async (request) => {
    const { url, config } = request.routeOptions;
    if (!url) return;
    const identity = await authenticate(db, request);
    request.actor = identity ? await loadActor(db, identity) : null;
    request.csrfToken = identity?.csrfToken;
    const allowed = PERMISSIONS[config.permission!];
    if (allowed === null) return;
    if (config.firstAccount && !(await db.selectFrom('users').select('id').limit(1).executeTakeFirst())) return;
    const { actor } = request;
    if (!actor) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    const changes = request.method !== 'GET' && request.method !== 'HEAD';
    // Another site can make a browser send the cookie, but cannot read this value.
    if (changes && identity!.csrfToken && request.headers['x-csrf-token'] !== identity!.csrfToken) {
      throw new ApiError(403, 'ACCESS_DENIED', 'Your session could not be confirmed. Reload the page and try again.');
    }
    if (allowed !== 'any' && !actor.roles.some((role) => (allowed as readonly string[]).includes(role))) throw denied();
    if (LOCKABLE.includes(config.permission!) && !universityWide(actor) && (await lockState(db)).locked) {
      throw new ApiError(403, 'DATA_LOCKED', 'The data is locked. Ask the exam officer to make this change.');
    }
  });
}
