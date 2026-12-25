import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../../db/index.js';
import { deleteRow, given, insertRow, updateRow } from '../../db/write.js';
import { requireScope, requireTarget } from '../../plugins/access.js';
import { integer, linkedId, object, pathId, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

type ById = { Params: { id: string } };

export function venueRoutes(app: FastifyInstance, db: Db) {
  const select = () =>
    db.selectFrom('venue').select([
      'ID as id', 'cenID as centreId', 'vCode as venueCode', 'Name as name', 'Capacity as capacity', 'Type as type',
      'Preference as preference', 'actualcap as actualCapacity', 'InUse as inUse',
    ]);
  const change = async (request: FastifyRequest) => ({
    request, actor: request.actor, table: 'venue', key: 'ID',
  });
  const existing = async (id: number) => {
    const row = await select().where('ID', '=', id).executeTakeFirst();
    if (!row) throw new ApiError(404, 'NOT_FOUND', `INTEGRITY-ERROR: Venue ${id} not found`);
    return row;
  };
  const fields = (input: unknown) => {
    const body = object(input);
    return {
      vCode: text(body, 'venueCode'), Name: text(body, 'name'), Capacity: integer(body, 'capacity'),
      actualcap: integer(body, 'actualCapacity'), Type: integer(body, 'type'),
      Preference: integer(body, 'preference'), InUse: integer(body, 'inUse'), cenID: linkedId(body, 'centre'),
    };
  };

  app.get('/venue/get', allow('venues.read'), async () => select().orderBy('ID').execute());

  app.post('/venue/post', allow('venues.write'), async (request) => {
    const values = fields(request.body);
    check('venue', values);
    if (values.cenID == null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Venue MUST be assigned to a College (cenID)');
    }
    const context = await change(request);
    await requireScope(db, context.actor, null, values.cenID);
    await requireTarget(db, context.actor, null, values.cenID);
    await insertRow(db, context, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? null])));
    return 'Venue added successfully';
  });

  app.put<ById>('/venue/update/:id', allow('venues.write'), async (request) => {
    const id = pathId(request.params.id);
    const values = fields(request.body);
    check('venue', values);
    const current = await existing(id);
    const context = await change(request);
    await requireScope(db, context.actor, null, current.centreId);
    if (values.cenID != null) await requireTarget(db, context.actor, null, values.cenID);
    await updateRow(db, context, id, given(values));
    return existing(id);
  });

  app.delete<ById>('/venue/delete/:id', allow('venues.write'), async (request) => {
    const id = pathId(request.params.id);
    const current = await existing(id);
    const context = await change(request);
    await requireScope(db, context.actor, null, current.centreId);
    await deleteRow(db, context, id);
    return 'Venue deleted successfully';
  });
}
