// Who may change what. These rules mirror the previous API, plus a check on the
// college or department a record is being created in or moved to.
import type { Kysely } from 'kysely';
import type { Actor } from './actor.js';
import { ApiError, denied } from './errors.js';

const refuse = (message: string) => new ApiError(403, 'ACCESS_DENIED', message);
const INVALID_USER = 'Access Denied: Invalid user or role.';

export function requireAdmin(actor: Actor | null): asserts actor is Actor {
  if (!actor) throw refuse(INVALID_USER);
  if (actor.role !== 'AD') throw refuse('Timetable generation is restricted to Administrators only.');
}

export function requireAdminOrRep(actor: Actor | null): asserts actor is Actor {
  if (!actor) throw refuse(INVALID_USER);
  if (actor.role !== 'AD' && actor.role !== 'CR') {
    throw refuse('Venue operations are restricted to Admin and College Representatives only.');
  }
}

const collegeOf = async (db: Kysely<any>, departmentId: number) =>
  (await db.selectFrom('department').select('CollegeID').where('ID', '=', departmentId).executeTakeFirst())
    ?.CollegeID ?? null;

/** The record as it stands: a college rep reaches it through either its college or its department. */
export async function requireScope(
  db: Kysely<any>, actor: Actor | null, departmentId: number | null | undefined, collegeId: number | null | undefined,
): Promise<void> {
  if (actor?.role === 'AD') return;
  if (actor?.role === 'CR' && actor.collegeId !== null) {
    if (collegeId === actor.collegeId) return;
    if (departmentId != null && (await collegeOf(db, departmentId)) === actor.collegeId) return;
  } else if (actor && (actor.role === 'DR' || actor.role === 'ST')) {
    if (actor.departmentId !== null && departmentId === actor.departmentId) return;
  }
  throw denied();
}

/** Where a record is going: every college and department named must be the actor's own. */
export async function requireTarget(
  db: Kysely<any>, actor: Actor | null, departmentId: number | null | undefined, collegeId: number | null | undefined,
): Promise<void> {
  if (actor?.role === 'AD') return;
  if (!actor) throw denied();
  const own = actor.role === 'CR'
    ? actor.collegeId
    : actor.departmentId === null ? null : await collegeOf(db, actor.departmentId);
  if (own === null) throw denied();
  if (collegeId != null && collegeId !== own) throw denied();
  if (departmentId == null) return;
  if (actor.role === 'CR' ? (await collegeOf(db, departmentId)) !== own : departmentId !== actor.departmentId) {
    throw denied();
  }
}
