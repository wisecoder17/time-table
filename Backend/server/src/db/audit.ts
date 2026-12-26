import type { FastifyRequest } from 'fastify';
import type { Kysely } from 'kysely';
import type { Actor } from '../plugins/actor.js';

export interface AuditEntry {
  action: 'create' | 'update' | 'delete' | 'activate' | 'trigger' | 'request' | 'signin' | 'signout';
  type: string;
  id?: string | number | null;
  before?: unknown;
  after?: unknown;
  outcome?: 'allowed' | 'denied' | 'failed';
  reason?: string;
}

const SECRET = new Set(['password']);

const json = (value: unknown) =>
  value === undefined || value === null
    ? null
    : JSON.stringify(value, (key, item) => (SECRET.has(key) ? undefined : item));

/** Call inside the transaction that makes the change, so both happen or neither. */
export async function audit(db: Kysely<any>, request: FastifyRequest, actor: Actor | null, entry: AuditEntry) {
  // Whoever is signing in has proved nothing yet, so a name they claim is not recorded.
  const claimed = entry.type === 'sign_in' ? undefined : request.headers['x-actor-username'];
  await db
    .insertInto('audit_event')
    .values({
      actor_id: actor?.id ?? null,
      actor_username: (actor?.username ?? (typeof claimed === 'string' ? claimed : null))?.slice(0, 100) ?? null,
      actor_role: actor?.role ?? null,
      actor_college_id: actor?.collegeId ?? null,
      actor_department_id: actor?.departmentId ?? null,
      identity_verified: actor?.verified ? 1 : 0,
      action: entry.action,
      record_type: entry.type,
      record_id: entry.id === undefined || entry.id === null ? null : String(entry.id).slice(0, 100),
      before_value: json(entry.before),
      after_value: json(entry.after),
      reason: entry.reason?.slice(0, 255) ?? null,
      request_id: request.id,
      outcome: entry.outcome ?? 'allowed',
    })
    .execute();
}
