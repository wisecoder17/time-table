import type { FastifyRequest } from 'fastify';
import type { Db } from '../db/index.js';

export interface Actor {
  id: number;
  username: string;
  role: string;
  collegeId: number | null;
  departmentId: number | null;
}

/**
 * The only place that decides who is calling. The header is still trusted as
 * it stands: there is no sign-in yet, so this must not be exposed to a network.
 */
export async function getActor(db: Db, request: FastifyRequest): Promise<Actor | null> {
  const username = request.headers['x-actor-username'];
  if (typeof username !== 'string') return null;
  const user = await db
    .selectFrom('users')
    .innerJoin('role', 'role.id', 'users.role_id')
    .select(['users.id', 'users.username', 'role.code', 'users.college_id', 'users.department_id'])
    .where('users.username', '=', username)
    .executeTakeFirst();
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    role: user.code.toUpperCase(),
    collegeId: user.college_id,
    departmentId: user.department_id,
  };
}
