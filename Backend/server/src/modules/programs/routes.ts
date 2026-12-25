import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../../db/index.js';
import { deleteRow, insertRow, updateRow } from '../../db/write.js';
import { requireScope, requireTarget } from '../../plugins/access.js';
import { getActor } from '../../plugins/actor.js';
import { integer, linkedId, missing, object, pathId, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';

type ById = { Params: { id: string } };

export function programRoutes(app: FastifyInstance, db: Db) {
  const select = () =>
    db.selectFrom('program').select([
      'ID as id', 'DeptID as departmentId', 'code', 'Name as name', 'Duration as duration',
      'TCompU as totalCompulsoryUnits', 'TReqU as totalRequiredUnits', 'MinEU as minElectiveUnits',
      'EntryReq as entryRequirements',
    ]);
  const change = async (request: FastifyRequest) => ({
    request, actor: await getActor(db, request), table: 'program', key: 'ID',
  });
  const existing = async (id: number) => {
    const row = await select().where('ID', '=', id).executeTakeFirst();
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Program not found');
    return row;
  };
  const fields = (input: unknown) => {
    const body = object(input);
    return {
      Name: text(body, 'name') ?? null,
      code: text(body, 'code') ?? null,
      Duration: integer(body, 'duration') ?? null,
      DeptID: linkedId(body, 'department') ?? null,
      TCompU: integer(body, 'totalCompulsoryUnits') ?? null,
      TReqU: integer(body, 'totalRequiredUnits') ?? null,
      MinEU: integer(body, 'minElectiveUnits') ?? null,
      EntryReq: text(body, 'entryRequirements') ?? null,
    };
  };

  app.get('/program/get', async () => select().orderBy('ID').execute());

  app.post('/program/post', async (request) => {
    const values = fields(request.body);
    const body = object(request.body);
    if (values.DeptID === null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Program MUST be assigned to a Department');
    }
    const CollegeID = linkedId(body, 'centre') ?? null;
    const context = await change(request);
    await requireScope(db, context.actor, values.DeptID, CollegeID);
    await requireTarget(db, context.actor, values.DeptID, CollegeID);
    await insertRow(db, context, {
      ...values, CollegeID, NameCode: text(body, 'nameCode') ?? null,
      newCodeID: integer(body, 'newCodeId') ?? null, CoordID: integer(body, 'coordinatorId') ?? null,
    });
    return 'Program added successfully';
  });

  // An update replaces these fields: one that is left out is cleared.
  app.put<ById>('/program/update/:id', async (request) => {
    const id = pathId(request.params.id);
    const values = fields(request.body);
    const current = await existing(id);
    const context = await change(request);
    if (current.departmentId !== null) await requireScope(db, context.actor, current.departmentId, null);
    if (values.DeptID !== null) await requireTarget(db, context.actor, values.DeptID, null);
    if (values.Name === null) throw missing();
    await updateRow(db, context, id, values);
    return existing(id);
  });

  app.delete<ById>('/program/delete/:id', async (request) => {
    const id = pathId(request.params.id);
    const current = await existing(id);
    const context = await change(request);
    if (current.departmentId !== null) await requireScope(db, context.actor, current.departmentId, null);
    await deleteRow(db, context, id);
    return 'Program deleted successfully';
  });
}
