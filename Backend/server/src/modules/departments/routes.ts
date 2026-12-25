import type { FastifyInstance, FastifyRequest } from 'fastify';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { given, insertRow, updateRow } from '../../db/write.js';
import { universityWide } from '../../plugins/access.js';
import { integer, linkedId, object, pathId, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

type ById = { Params: { id: string } };

export function departmentRoutes(app: FastifyInstance, db: Db) {
  const select = () =>
    db.selectFrom('department').select(['ID as id', 'Code as code', 'Name as name', 'CollegeID as centreId']);
  const change = async (request: FastifyRequest) => ({
    request, actor: request.actor, table: 'department', key: 'ID',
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

  app.get('/department/get', allow('signed-in'), async (request) => {
    const actor = request.actor!;
    let query = select().orderBy('ID');
    if (!universityWide(actor)) {
      if (actor.collegeId === null) return [];
      query = query.where('CollegeID', '=', actor.collegeId);
    }
    return query.execute();
  });

  app.post('/department/post', allow('org.write'), async (request) => {
    const values = fields(request.body);
    check('department', values);
    if (values.CollegeID == null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Department MUST be assigned to a Centre');
    }
    const context = await change(request);
    await insertRow(db, context, {
      Code: values.Code ?? null, Name: values.Name ?? null, CollegeID: values.CollegeID, HODID: values.HODID ?? null,
    });
    return 'Department added successfully';
  });

  app.put<ById>('/department/update/:id', allow('org.write'), async (request) => {
    const id = pathId(request.params.id);
    const sent = fields(request.body);
    check('department', sent);
    const { Code, Name, CollegeID } = sent;
    const current = await existing(id);
    const context = await change(request);
    await updateRow(db, context, id, given({ Code, Name, CollegeID }));
    return existing(id);
  });

  app.delete<ById>('/department/delete/:id', allow('org.write'), async (request) => {
    const id = pathId(request.params.id);
    const current = await existing(id);
    const context = await change(request);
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
