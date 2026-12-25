// Colleges. "/centre" and "/college" are the same records under two names.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { given, insertRow, updateRow } from '../../db/write.js';
import { requireAdmin } from '../../plugins/access.js';
import { getActor } from '../../plugins/actor.js';
import { integer, object, pathId, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';

type ById = { Params: { id: string } };

export function collegeRoutes(app: FastifyInstance, db: Db) {
  const select = () => db.selectFrom('centre').select(['id', 'Code as code', 'name', 'type', 'state']);
  const change = async (request: FastifyRequest) => ({
    request, actor: await getActor(db, request), table: 'centre', key: 'id',
  });
  const existing = async (id: number) => {
    const row = await select().where('id', '=', id).executeTakeFirst();
    if (!row) throw new ApiError(404, 'NOT_FOUND', `INTEGRITY-ERROR: Centre ${id} not found`);
    return row;
  };
  const fields = (input: unknown) => {
    const body = object(input);
    return {
      Code: text(body, 'code'), name: text(body, 'name'), type: integer(body, 'type'), state: text(body, 'state'),
      enCount: integer(body, 'enrollmentCount'), totalVCap: integer(body, 'totalVenueCapacity'),
      zoneCount: integer(body, 'zoneCount'),
    };
  };

  for (const base of ['/centre', '/college']) {
    app.get(`${base}/get`, async () => select().orderBy('id').execute());

    app.post(`${base}/post`, async (request) => {
      const values = fields(request.body);
      const context = await change(request);
      requireAdmin(context.actor);
      if (!values.Code) throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Centre Code is mandatory');
      await insertRow(db, context, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? null])));
      return 'Centre added successfully';
    });

    app.put<ById>(`${base}/update/:id`, async (request) => {
      const id = pathId(request.params.id);
      const { Code, name, type, state } = fields(request.body);
      await existing(id);
      const context = await change(request);
      requireAdmin(context.actor);
      await updateRow(db, context, id, given({ Code, name, type, state }));
      return existing(id);
    });

    app.delete<ById>(`${base}/delete/:id`, async (request) => {
      const id = pathId(request.params.id);
      await existing(id);
      const context = await change(request);
      requireAdmin(context.actor);
      await removeCollege(db, context, id);
      return 'Centre deleted successfully';
    });
  }
}

/** Takes the college's departments, programmes and venues with it. Staff and students block. */
async function removeCollege(db: Db, context: Parameters<typeof insertRow>[1], id: number) {
  await db.transaction().execute(async (trx) => {
    const has = async (table: 'staffmc' | 'student', column: 'CollegeID' | 'cenID') =>
      Boolean(await trx.selectFrom(table as any).select(column as any).where(column as any, '=', id).limit(1).executeTakeFirst());
    const uses = [
      ...((await has('staffmc', 'CollegeID')) ? ['staff'] : []),
      ...((await has('student', 'cenID')) ? ['students'] : []),
    ];
    if (uses.length) {
      throw new ApiError(409, 'CONFLICT', `This college cannot be deleted: it still has ${uses.join(' and ')}.`);
    }
    const college = await trx.selectFrom('centre').selectAll().where('id', '=', id).executeTakeFirst();
    const departments = await trx.selectFrom('department').selectAll().where('CollegeID', '=', id).execute();
    const ids = departments.map((row) => row.ID);
    const programs = ids.length ? await trx.selectFrom('program').selectAll().where('DeptID', 'in', ids).execute() : [];
    const venues = await trx.selectFrom('venue').selectAll().where('cenID', '=', id).execute();
    if (ids.length) {
      await trx.deleteFrom('program').where('DeptID', 'in', ids).execute();
      await trx.deleteFrom('department').where('ID', 'in', ids).execute();
    }
    await trx.deleteFrom('venue').where('cenID', '=', id).execute();
    await trx.deleteFrom('centre').where('id', '=', id).execute();
    await audit(trx, context.request, context.actor, {
      action: 'delete', type: 'centre', id, before: { ...college, departments, programs, venues },
    });
  });
}
