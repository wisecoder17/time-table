// Which records a caller reaches. Whether they may act at all is in permissions.ts.
import type { Kysely } from 'kysely';
import type { Actor } from './actor.js';
import { denied } from './errors.js';

/** Administrators and exam officers work across the whole university. */
export const universityWide = (actor: Actor | null): boolean =>
  actor !== null && actor.roles.some((role) => role === 'AD' || role === 'EO');

/** The college a college rep acts for. */
export const repCollege = (actor: Actor | null): number | null =>
  actor?.roles.includes('CR') ? actor.collegeId : null;

export const collegeOfDepartment = async (db: Kysely<any>, departmentId: number) =>
  (await db.selectFrom('department').select('CollegeID').where('ID', '=', departmentId).executeTakeFirst())
    ?.CollegeID ?? null;

/** The record as it stands: a college rep reaches it through either its college or its department. */
export async function requireScope(
  db: Kysely<any>, actor: Actor | null, departmentId: number | null | undefined, collegeId: number | null | undefined,
): Promise<void> {
  if (universityWide(actor)) return;
  const own = repCollege(actor);
  if (own !== null) {
    if (collegeId === own) return;
    if (departmentId != null && (await collegeOfDepartment(db, departmentId)) === own) return;
  }
  throw denied();
}

/** Where a record is going: every college and department named must be the rep's own. */
export async function requireTarget(
  db: Kysely<any>, actor: Actor | null, departmentId: number | null | undefined, collegeId: number | null | undefined,
): Promise<void> {
  if (universityWide(actor)) return;
  const own = repCollege(actor);
  if (own === null) throw denied();
  if (collegeId != null && collegeId !== own) throw denied();
  if (departmentId != null && (await collegeOfDepartment(db, departmentId)) !== own) throw denied();
}
