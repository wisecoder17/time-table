import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';
import { deleteRow, given, insertRow, updateRow } from '../../db/write.js';
import { collegeOfDepartment, requireScope, requireTarget, universityWide } from '../../plugins/access.js';
import type { Actor } from '../../plugins/actor.js';
import { integer, linkedId, object, pathId, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

type ById = { Params: { id: string } };

const dto = (row: Database['staffmc']) => ({
  id: row.serial, staffId: row.StaffID, title: row.Title, surname: row.Surname, firstname: row.FirstName,
  middlename: row.MiddleName, statusId: row.StatusID, inUse: row.InUse === 1, dutyCount: row.DutyCount,
  collegeId: row.CollegeID,
});

export function staffRoutes(app: FastifyInstance, db: Db) {
  const change = async (request: FastifyRequest) => ({
    request, actor: request.actor, table: 'staffmc', key: 'serial',
  });
  const existing = async (id: number) => {
    const row = await db.selectFrom('staffmc').selectAll().where('serial', '=', id).executeTakeFirst();
    if (!row) throw new ApiError(404, 'NOT_FOUND', `INTEGRITY-ERROR: Staff serial ${id} not found`);
    return row;
  };
  const fields = (input: unknown) => {
    const body = object(input);
    return {
      Surname: text(body, 'surname'), FirstName: text(body, 'firstname'), MiddleName: text(body, 'middlename'),
      Title: text(body, 'title'), StaffID: text(body, 'staffId'), StatusID: integer(body, 'statusId'),
      InUse: integer(body, 'inUse'), DutyCount: integer(body, 'dutyCount'), ShortName: text(body, 'shortName'),
      CollegeID: linkedId(body, 'college'),
    };
  };

  // Staff belong to a college, so a department rep sees that department's college.
  const collegeOf = async (actor: Actor) => {
    if (actor.roles.includes('CR') && actor.collegeId !== null) return actor.collegeId;
    return actor.departmentId === null ? null : collegeOfDepartment(db, actor.departmentId);
  };

  app.get('/staff/get', allow('staff.read'), async (request) => {
    const actor = request.actor!;
    let query = db.selectFrom('staffmc').selectAll().orderBy('serial');
    if (!universityWide(actor)) {
      if (actor.roles.some((role) => role === 'CR' || role === 'DR')) {
        const collegeId = await collegeOf(actor);
        if (collegeId === null) return [];
        query = query.where('CollegeID', '=', collegeId);
      } else {
        // Anyone else sees only their own record.
        if (actor.staffId === null) return [];
        query = query.where('serial', '=', actor.staffId);
      }
    }
    return (await query.execute()).map(dto);
  });

  app.post('/staff/post', allow('staff.write'), async (request) => {
    const values = fields(request.body);
    check('staff', values);
    if (values.CollegeID == null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Staff MUST be assigned to a College (cenID)');
    }
    if (values.StaffID != null) {
      const taken = await db.selectFrom('staffmc').select('serial').where('StaffID', '=', values.StaffID).executeTakeFirst();
      if (taken) {
        throw new ApiError(409, 'CONFLICT', `INTEGRITY-ERROR: Staff with ID ${values.StaffID} already exists.`);
      }
    }
    const context = await change(request);
    await requireScope(db, context.actor, null, values.CollegeID);
    await requireTarget(db, context.actor, null, values.CollegeID);
    await insertRow(db, context, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? null])));
    return 'Staff added successfully';
  });

  app.put<ById>('/staff/update/:id', allow('staff.write'), async (request) => {
    const id = pathId(request.params.id);
    const values = fields(request.body);
    check('staff', values);
    const current = await existing(id);
    const context = await change(request);
    await requireScope(db, context.actor, null, current.CollegeID);
    if (values.CollegeID != null) await requireTarget(db, context.actor, null, values.CollegeID);
    await updateRow(db, context, id, given(values));
    return dto(await existing(id));
  });

  app.delete<ById>('/staff/delete/:id', allow('staff.delete'), async (request) => {
    const id = pathId(request.params.id);
    const current = await existing(id);
    const context = await change(request);
    await requireScope(db, context.actor, null, current.CollegeID);
    await deleteRow(db, context, id);
    return 'Staff deleted successfully';
  });
}
