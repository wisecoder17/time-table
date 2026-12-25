import type { Identity } from '../auth/session.js';
import type { Db } from '../db/index.js';

export interface Actor {
  id: number;
  username: string;
  /** The account's own role. */
  role: string;
  /** Every role held, including the account's own. */
  roles: string[];
  collegeId: number | null;
  departmentId: number | null;
  staffId: number | null;
  verified: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    actor: Actor | null;
  }
}

export async function loadActor(db: Db, identity: Identity): Promise<Actor | null> {
  let query = db
    .selectFrom('users')
    .innerJoin('role', 'role.id', 'users.role_id')
    .leftJoin('user_disabled', 'user_disabled.user_id', 'users.id')
    // A disabled account is nobody, whatever session it still holds.
    .where('user_disabled.user_id', 'is', null)
    .select(['users.id', 'users.username', 'role.code', 'users.college_id', 'users.department_id', 'users.staff_id']);
  if (identity.userId !== undefined) query = query.where('users.id', '=', identity.userId);
  else query = query.where('users.username', '=', identity.username!);
  const user = await query.executeTakeFirst();
  if (!user) return null;
  const extra = await db
    .selectFrom('user_role')
    .innerJoin('role', 'role.id', 'user_role.role_id')
    .select('role.code')
    .where('user_role.user_id', '=', user.id)
    .execute();
  const role = user.code.toUpperCase();
  return {
    id: user.id,
    username: user.username,
    role,
    roles: [...new Set([role, ...extra.map((row) => row.code.toUpperCase())])],
    collegeId: user.college_id,
    departmentId: user.department_id,
    staffId: user.staff_id,
    verified: identity.verified,
  };
}
