import bcrypt from 'bcryptjs';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../../db/index.js';
import { endSession, endSessionsOf, startSession } from '../../auth/session.js';
import { loginThrottle } from '../../auth/throttle.js';
import { audit } from '../../db/audit.js';
import { utcNow } from '../../db/write.js';
import { linkedId, missing, object, text, unreadable } from '../../plugins/body.js';
import { ApiError, denied } from '../../plugins/errors.js';
import { collegeOfDepartment } from '../../plugins/access.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

const BAD_LOGIN = 'Invalid username or password';

export function userRoutes(app: FastifyInstance, db: Db, secureCookies: boolean) {
  const throttle = loginThrottle();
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

  /** A rep's reach comes from the college or department, so the account must carry one that fits. */
  const requireAssignment = async (codes: string[], collegeId: number | null, departmentId: number | null) => {
    if (codes.includes('CR') && collegeId === null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'A college representative needs a college.');
    }
    if (!codes.includes('DR')) return;
    if (departmentId === null || collegeId === null || (await collegeOfDepartment(db, departmentId)) !== collegeId) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'A department representative needs a department in their college.');
    }
  };

  // Existing accounts use the "$2a$" form of the hash, so new ones match.
  const hashOf = async (password: string) => (await bcrypt.hash(password, 10)).replace(/^\$2b\$/, '$2a$');

  const setPassword = (request: FastifyRequest, userId: number, hashed: string, keep?: FastifyRequest) =>
    db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ password: hashed }).where('id', '=', userId).execute();
      await endSessionsOf(trx, userId, keep);
      await audit(trx, request, request.actor, { action: 'update', type: 'users', id: userId, after: { passwordChanged: true } });
    });

  /** A new password, held to the same rule as the one an account is created with. */
  const newPassword = (input: unknown, field: string) => {
    const password = text(object(input), field) ?? null;
    if (password === null) throw missing();
    check('account', { password });
    return password;
  };

  app.post('/auth/password', allow('signed-in'), async (request) => {
    const current = text(object(request.body), 'currentPassword') ?? null;
    if (current === null) throw missing();
    const next = newPassword(request.body, 'newPassword');
    const { id } = request.actor!;
    const attempt = `${request.ip}|password|${id}`;
    throttle.check(attempt);
    const user = await users().where('users.id', '=', id).executeTakeFirstOrThrow();
    if (!(await bcrypt.compare(current, user.password))) {
      throttle.failed(attempt);
      // Not 401: the caller is signed in, and the screen treats 401 as signed out.
      throw new ApiError(400, 'INVALID_ARGUMENT', 'The current password is not right.');
    }
    throttle.succeeded(attempt);
    await setPassword(request, id, await hashOf(next), request);
    return { message: 'Password changed' };
  });

  app.put<{ Params: { username: string } }>('/users/:username/password', allow('users.manage'), async (request) => {
    const next = newPassword(request.body, 'password');
    const user = await users().where('users.username', '=', request.params.username).executeTakeFirst();
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');
    if (user.id === request.actor!.id) {
      throw new ApiError(400, 'BAD_REQUEST', 'Change your own password with your current one.');
    }
    await setPassword(request, user.id, await hashOf(next));
    return { message: 'Password reset' };
  });

  /**
   * First statement of a change that could leave nobody able to administer. A second
   * such change waits here until the first is stored, and then sees what it did.
   */
  const oneAdministratorChangeAtATime = async (trx: Db) => {
    await trx.selectFrom('role').select('id').where('code', '=', 'AD').forUpdate().execute();
  };

  /** Call inside a change that could leave nobody able to administer. */
  const requireAnAdministrator = async (trx: Db, message: string) => {
    const admin = await trx.selectFrom('role').select('id').where('code', '=', 'AD').executeTakeFirstOrThrow();
    const active = trx.selectFrom('users')
      .leftJoin('user_disabled', 'user_disabled.user_id', 'users.id')
      .where('user_disabled.user_id', 'is', null)
      .select('users.id');
    const own = await active.where('users.role_id', '=', admin.id).limit(1).executeTakeFirst();
    const added = await active.innerJoin('user_role', 'user_role.user_id', 'users.id')
      .where('user_role.role_id', '=', admin.id).limit(1).executeTakeFirst();
    if (!own && !added) throw new ApiError(409, 'CONFLICT', message);
  };

  const named = async (username: string) => {
    const user = await users().where('users.username', '=', username).executeTakeFirst();
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');
    return user;
  };

  // Changes what an account is and where it belongs. Every field is sent; one left out is cleared.
  app.put<{ Params: { username: string } }>('/users/:username', allow('users.manage'), async (request) => {
    const body = object(request.body);
    const roleId = linkedId(body, 'role') ?? null;
    if (roleId === null) throw missing();
    const values = {
      role_id: roleId, college_id: linkedId(body, 'college') ?? null,
      department_id: linkedId(body, 'department') ?? null, staff_id: linkedId(body, 'staff') ?? null,
      email: text(body, 'email') ?? null,
    };
    const user = await named(request.params.username);
    const role = await db.selectFrom('role').select('code').where('id', '=', roleId).executeTakeFirst();
    if (!role) throw new ApiError(400, 'BAD_REQUEST', 'That role does not exist.');
    const extra = (await db.selectFrom('user_role').innerJoin('role', 'role.id', 'user_role.role_id')
      .select('role.code').where('user_role.user_id', '=', user.id).execute()).map((row) => row.code);
    await requireAssignment([role.code, ...extra], values.college_id, values.department_id);

    await db.transaction().execute(async (trx) => {
      await oneAdministratorChangeAtATime(trx);
      const read = () => trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirst();
      const before = await read();
      await trx.updateTable('users').set(values).where('id', '=', user.id).execute();
      // The main role is not also held as an added one.
      await trx.deleteFrom('user_role').where('user_id', '=', user.id).where('role_id', '=', roleId).execute();
      await requireAnAdministrator(trx, 'The last administrator cannot lose that role.');
      await audit(trx, request, request.actor, { action: 'update', type: 'users', id: user.id, before, after: await read() });
    });
    return dto(await named(user.username));
  });

  app.put<{ Params: { username: string } }>('/users/:username/status', allow('users.manage'), async (request) => {
    const disabled = object(request.body).disabled;
    if (typeof disabled !== 'boolean') throw unreadable();
    const user = await named(request.params.username);
    if (user.id === request.actor!.id) throw new ApiError(400, 'BAD_REQUEST', 'You cannot disable your own account.');

    await db.transaction().execute(async (trx) => {
      await oneAdministratorChangeAtATime(trx);
      const before = await trx.selectFrom('user_disabled').select('user_id').where('user_id', '=', user.id).executeTakeFirst();
      if (disabled) {
        await trx.insertInto('user_disabled').ignore().values({ user_id: user.id }).execute();
        await endSessionsOf(trx, user.id);
        await requireAnAdministrator(trx, 'The last administrator cannot be disabled.');
      } else {
        await trx.deleteFrom('user_disabled').where('user_id', '=', user.id).execute();
      }
      await audit(trx, request, request.actor, {
        action: 'update', type: 'users', id: user.id, before: { disabled: Boolean(before) }, after: { disabled },
      });
    });
    return { username: user.username, disabled };
  });

  // Every account with the roles added to it, and the roles there are to give.
  app.get('/auth/accounts', allow('users.manage'), async () => {
    const roles = await db.selectFrom('role').select(['id', 'code', 'name']).orderBy('id').execute();
    const added = await db.selectFrom('user_role').innerJoin('role', 'role.id', 'user_role.role_id')
      .select(['user_role.user_id', 'role.code']).orderBy('role.id').execute();
    const off = (await db.selectFrom('user_disabled').select('user_id').execute()).map((row) => row.user_id);
    const accounts = (await users().orderBy('users.username').execute()).map((user) => ({
      ...dto(user), disabled: off.includes(user.id), extraRoles: added.filter((row) => row.user_id === user.id).map((row) => row.code),
    }));
    return { roles, accounts };
  });

  app.get('/users/all', allow('users.read'), async (request) => {
    const actor = request.actor!;
    let query = users().orderBy('users.id');
    if (!actor.roles.includes('AD')) {
      if (actor.collegeId === null) return [];
      query = query.where('users.college_id', '=', actor.collegeId);
    }
    return (await query.execute()).map(dto);
  });

  // People see their own account; a college rep also sees those of the college.
  app.get<{ Params: { username: string } }>('/users/:username', allow('signed-in'), async (request, reply) => {
    const actor = request.actor!;
    const user = await users().where('users.username', '=', request.params.username).executeTakeFirst();
    const own = user?.id === actor.id;
    const ofCollege = actor.roles.includes('CR') && actor.collegeId !== null && user?.college_id === actor.collegeId;
    if (!own && !ofCollege && !actor.roles.includes('AD')) throw denied();
    return user ? dto(user) : reply.code(404).send();
  });

  const register = { config: { permission: 'users.manage', firstAccount: true } } as const;
  app.post('/users/register', register, async (request) => {
    const body = object(request.body);
    const username = text(body, 'username') ?? null;
    const password = text(body, 'password') ?? null;
    const roleId = linkedId(body, 'role') ?? null;
    const collegeId = linkedId(body, 'college') ?? null;
    const departmentId = linkedId(body, 'department') ?? null;
    const staffId = linkedId(body, 'staff') ?? null;
    const email = text(body, 'email') ?? null;

    const { actor } = request;
    if (username === null || password === null || roleId === null) throw missing();
    check('account', { username, password });
    const role = await db.selectFrom('role').select('code').where('id', '=', roleId).executeTakeFirst();
    await requireAssignment(role ? [role.code] : [], collegeId, departmentId);

    const hashed = await hashOf(password);
    const id = await db.transaction().execute(async (trx) => {
      const first = !(await trx.selectFrom('users').select('id').limit(1).executeTakeFirst());
      const result = await trx.insertInto('users').values({
        username, password: hashed, role_id: roleId, college_id: collegeId, department_id: departmentId,
        staff_id: staffId, email, created_at: utcNow(),
      } as never).executeTakeFirstOrThrow();
      const newId = Number(result.insertId);
      // The first account sets the installation up, so it can also run the exam cycle.
      const officer = first
        ? await trx.selectFrom('role').select('id').where('code', '=', 'EO').executeTakeFirst()
        : undefined;
      if (officer) await trx.insertInto('user_role').ignore().values({ user_id: newId, role_id: officer.id }).execute();
      const after = await trx.selectFrom('users').selectAll().where('id', '=', newId).executeTakeFirst();
      await audit(trx, request, actor, { action: 'create', type: 'users', id: newId, after });
      return newId;
    });
    return {
      id, username, roleId, roleCode: null, collegeId, departmentId, staffId, email,
    };
  });

  type Found = NonNullable<Awaited<ReturnType<ReturnType<typeof users>['executeTakeFirst']>>>;

  /** Notes a sign-in. Best effort: a log that cannot be written must not keep anyone out. */
  const noteSignIn = async (request: FastifyRequest, user: Found | undefined, reason?: string, proved = !reason) => {
    const actor = user
      ? {
        id: user.id, username: user.username, role: (user.roleCode ?? '').toUpperCase(), roles: [],
        collegeId: user.college_id, departmentId: user.department_id, staffId: user.staff_id, verified: proved,
      }
      : null;
    try {
      await audit(db, request, actor, {
        action: 'signin', type: 'sign_in', id: user?.id, reason, outcome: reason ? 'failed' : 'allowed',
      });
    } catch (failure) {
      request.log.error(failure);
    }
  };

  app.post('/users/login', allow('public'), async (request, reply) => {
    const input = request.body;
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      throw new ApiError(400, 'BAD_REQUEST', 'The request could not be read.');
    }
    const { username, password } = input as { username?: unknown; password?: unknown };
    // The database matches names whatever their case or trailing spaces, so count them as one.
    const attempt = `${request.ip}|${String(username).trim().toLowerCase()}`;
    throttle.check(attempt);
    const user = typeof username === 'string'
      ? await users().where('users.username', '=', username).executeTakeFirst()
      : undefined;
    const refuse = async () => {
      const locked = throttle.failed(attempt);
      // What was typed is not kept: people type secrets into the name box.
      await noteSignIn(request, user, user ? 'Wrong credentials' : 'Unknown name');
      // Said once; tries made while locked are refused above and not noted.
      if (locked) await noteSignIn(request, user, 'Too many attempts: further tries are refused for a while');
      return reply.code(401).type('text/plain;charset=UTF-8').send(BAD_LOGIN);
    };
    if (!user) return refuse();
    if (typeof password !== 'string') throw new ApiError(400, 'BAD_REQUEST', 'A password is required.');
    if (!(await bcrypt.compare(password, user.password))) return refuse();
    throttle.succeeded(attempt);
    // Said only once the password has proved who is asking.
    if (await db.selectFrom('user_disabled').select('user_id').where('user_id', '=', user.id).executeTakeFirst()) {
      await noteSignIn(request, user, 'Account disabled', true);
      return reply.code(401).type('text/plain;charset=UTF-8').send('This account is disabled.');
    }
    await startSession(db, reply, user.id, secureCookies);
    await noteSignIn(request, user);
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

  app.get('/auth/me', allow('signed-in'), async (request) => {
    const actor = request.actor!;
    const user = await users().where('users.id', '=', actor.id).executeTakeFirstOrThrow();
    return { ...dto(user), roles: actor.roles, csrfToken: request.csrfToken };
  });

  app.post('/auth/logout', allow('signed-in'), async (request, reply) => {
    await endSession(db, request, reply, secureCookies);
    try {
      await audit(db, request, request.actor, { action: 'signout', type: 'sign_in', id: request.actor!.id });
    } catch (failure) {
      request.log.error(failure);
    }
    return { message: 'Signed out' };
  });

  // Sets the roles a person holds in addition to the account's own.
  app.put<{ Params: { username: string } }>('/users/:username/roles', allow('users.manage'), async (request) => {
    const sent = object(request.body).roles;
    if (!Array.isArray(sent) || !sent.every((code) => typeof code === 'string')) throw unreadable();
    const user = await users().where('users.username', '=', request.params.username).executeTakeFirst();
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');
    const known = await db.selectFrom('role').select(['id', 'code']).execute();
    const wanted = [...new Set(sent.map((code: string) => code.toUpperCase()))].map((code) => {
      const role = known.find((row) => row.code.toUpperCase() === code);
      if (!role) throw new ApiError(400, 'BAD_REQUEST', 'That role does not exist.');
      return role;
    });
    const extra = wanted.filter((role) => role.id !== user.role_id);
    await requireAssignment(extra.map((role) => role.code), user.college_id, user.department_id);

    await db.transaction().execute(async (trx) => {
      await oneAdministratorChangeAtATime(trx);
      const held = async () =>
        (await trx.selectFrom('user_role').innerJoin('role', 'role.id', 'user_role.role_id')
          .select('role.code').where('user_role.user_id', '=', user.id).execute()).map((row) => row.code);
      const before = await held();
      await trx.deleteFrom('user_role').where('user_id', '=', user.id).execute();
      for (const role of extra) await trx.insertInto('user_role').values({ user_id: user.id, role_id: role.id }).execute();

      await requireAnAdministrator(trx, 'The last administrator cannot lose that role.');

      await audit(trx, request, request.actor, {
        action: 'update', type: 'user_role', id: user.id, before: { roles: before }, after: { roles: await held() },
      });
    });
    return { username: user.username, roles: [...new Set([user.roleCode, ...extra.map((role) => role.code)])] };
  });
}
