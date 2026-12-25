import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';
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
