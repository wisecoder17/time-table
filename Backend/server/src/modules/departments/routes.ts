import type { FastifyInstance, FastifyRequest } from 'fastify';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { given, insertRow, updateRow } from '../../db/write.js';
import { requireAdminOrRep, requireScope, requireTarget } from '../../plugins/access.js';
import { getActor } from '../../plugins/actor.js';
import { integer, linkedId, object, pathId, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';

type ById = { Params: { id: string } };

export function departmentRoutes(app: FastifyInstance, db: Db) {
  const select = () =>
    db.selectFrom('department').select(['ID as id', 'Code as code', 'Name as name', 'CollegeID as centreId']);
  const change = async (request: FastifyRequest) => ({
    request, actor: await getActor(db, request), table: 'department', key: 'ID',
  });
  const existing = async (id: number) => {
    const row = await select().where('ID', '=', id).executeTakeFirst();
    if (!row) throw new ApiError(404, 'NOT_FOUND', `INTEGRITY-ERROR: Department ${id} not found`);
    return row;
  };
  const fields = (input: unknown) => {
    const body = object(input);
    return {
      Code: text(body, 'code'), Name: text(body, 'name'), CollegeID: linkedId(body, 'centre'),
      HODID: integer(body, 'headOfDepartmentId'),
    };
  };

  app.get('/department/get', async (request) => {
    const actor = await getActor(db, request);
    if (!actor || (actor.role !== 'AD' && actor.collegeId === null)) return [];
    let query = select().orderBy('ID');
    if (actor.role !== 'AD') query = query.where('CollegeID', '=', actor.collegeId!);
    return query.execute();
  });

  app.post('/department/post', async (request) => {
    const values = fields(request.body);
    if (values.CollegeID == null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Department MUST be assigned to a Centre');
    }
    const context = await change(request);
    requireAdminOrRep(context.actor);
    await requireScope(db, context.actor, null, values.CollegeID);
    await requireTarget(db, context.actor, null, values.CollegeID);
    await insertRow(db, context, {
      Code: values.Code ?? null, Name: values.Name ?? null, CollegeID: values.CollegeID, HODID: values.HODID ?? null,
    });
    return 'Department added successfully';
  });

  app.put<ById>('/department/update/:id', async (request) => {
    const id = pathId(request.params.id);
    const { Code, Name, CollegeID } = fields(request.body);
    const current = await existing(id);
    const context = await change(request);
    requireAdminOrRep(context.actor);
    await requireScope(db, context.actor, null, current.centreId);
    if (CollegeID != null) await requireTarget(db, context.actor, null, CollegeID);
    await updateRow(db, context, id, given({ Code, Name, CollegeID }));
    return existing(id);
  });

  app.delete<ById>('/department/delete/:id', async (request) => {
    const id = pathId(request.params.id);
    const current = await existing(id);
    const context = await change(request);
    requireAdminOrRep(context.actor);
    await requireScope(db, context.actor, null, current.centreId);
    await db.transaction().execute(async (trx) => {
      const before = await trx.selectFrom('department').selectAll().where('ID', '=', id).executeTakeFirst();
      const programs = await trx.selectFrom('program').selectAll().where('DeptID', '=', id).execute();
      await trx.deleteFrom('program').where('DeptID', '=', id).execute();
      await trx.deleteFrom('department').where('ID', '=', id).execute();
      await audit(trx, request, context.actor, { action: 'delete', type: 'department', id, before: { ...before, programs } });
    });
    return 'Department deleted successfully';
  });
}
