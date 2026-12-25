import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';
import { insertRow, utcNow } from '../../db/write.js';
import { requireScope, requireTarget } from '../../plugins/access.js';
import { getActor } from '../../plugins/actor.js';
import { linkedId, missing, object, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';

const BAD_LOGIN = 'Invalid username or password';

export function userRoutes(app: FastifyInstance, db: Db) {
  const users = () =>
    db
      .selectFrom('users')
      .leftJoin('role', 'role.id', 'users.role_id')
      .select([
        'users.id', 'users.username', 'users.password', 'users.role_id', 'role.code as roleCode',
        'users.college_id', 'users.department_id', 'users.staff_id', 'users.email',
      ]);

  const dto = (user: Awaited<ReturnType<ReturnType<typeof users>['execute']>>[number]) => ({
    id: user.id,
    username: user.username,
    roleId: user.role_id,
    roleCode: user.roleCode,
    collegeId: user.college_id,
    departmentId: user.department_id,
    staffId: user.staff_id,
    email: user.email,
  });

  app.get('/users/all', async () => (await users().orderBy('users.id').execute()).map(dto));

  app.get<{ Params: { username: string } }>('/users/:username', async (request, reply) => {
    const user = await users().where('users.username', '=', request.params.username).executeTakeFirst();
    return user ? dto(user) : reply.code(404).send();
  });

  app.post('/users/register', async (request) => {
    const body = object(request.body);
    const username = text(body, 'username') ?? null;
    const password = text(body, 'password') ?? null;
    const roleId = linkedId(body, 'role') ?? null;
    const collegeId = linkedId(body, 'college') ?? null;
    const departmentId = linkedId(body, 'department') ?? null;
    const staffId = linkedId(body, 'staff') ?? null;
    const email = text(body, 'email') ?? null;

    const actor = await getActor(db, request);
    const role = roleId === null
      ? undefined
      : await db.selectFrom('role').select('code').where('id', '=', roleId).executeTakeFirst();
    // The very first account needs no rights, so that a new installation can be set up.
    if (await db.selectFrom('users').select('id').limit(1).executeTakeFirst()) {
      await requireScope(db, actor, departmentId, collegeId);
      if (actor!.role !== 'AD' && actor!.role !== 'CR') {
        throw new ApiError(403, 'ACCESS_DENIED', 'ACCESS-DENIED: Only Admin or College Rep can manage users.');
      }
      await requireTarget(db, actor, departmentId, collegeId);
      if (actor!.role !== 'AD' && role?.code.toUpperCase() === 'AD') {
        throw new ApiError(403, 'ACCESS_DENIED', 'Only an administrator can create an administrator.');
      }
    }
    if (username === null || password === null || roleId === null) throw missing();

    // Existing accounts use the "$2a$" form of the hash, so new ones match.
    const hashed = (await bcrypt.hash(password, 10)).replace(/^\$2b\$/, '$2a$');
    const id = await insertRow(db, { request, actor, table: 'users', key: 'id' }, {
      username, password: hashed, role_id: roleId, college_id: collegeId, department_id: departmentId,
      staff_id: staffId, email, created_at: utcNow(),
    });
    return {
      id, username, roleId, roleCode: null, collegeId, departmentId, staffId, email,
    };
  });

  app.post('/users/login', async (request, reply) => {
    const input = request.body;
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      throw new ApiError(400, 'BAD_REQUEST', 'The request could not be read.');
    }
    const { username, password } = input as { username?: unknown; password?: unknown };
    const user = typeof username === 'string'
      ? await users().where('users.username', '=', username).executeTakeFirst()
      : undefined;
    const refuse = () => reply.code(401).type('text/plain;charset=UTF-8').send(BAD_LOGIN);
    if (!user) return refuse();
    if (typeof password !== 'string') throw new ApiError(400, 'BAD_REQUEST', 'A password is required.');
    if (!(await bcrypt.compare(password, user.password))) return refuse();
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      roleId: user.role_id,
      roleCode: user.roleCode,
      collegeId: user.college_id,
      departmentId: user.department_id,
    };
  });
}
