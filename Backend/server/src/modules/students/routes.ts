import type { FastifyInstance, FastifyRequest } from 'fastify';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { given, insertRow, updateRow } from '../../db/write.js';
import { collegeOfDepartment, repCollege, requireScope, requireTarget, universityWide } from '../../plugins/access.js';
import type { Actor } from '../../plugins/actor.js';
import { integer, linkedId, missing, object, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

// Matric numbers may contain "/", so these routes take the rest of the path.
type ByMatric = { Params: { '*': string } };

export function studentRoutes(app: FastifyInstance, db: Db) {
  const select = () =>
    db.selectFrom('student').select([
      'matricNo as id', 'matricNo', 'fulLname as fullName', 'level', 'deptID as departmentId', 'cenID as collegeId',
      'Programme as programme',
    ]);
  const change = async (request: FastifyRequest) => ({
    request, actor: request.actor, table: 'student', key: 'matricNo',
  });
  const find = (matric: string) => select().where('matricNo', '=', matric).executeTakeFirst();
  const existing = async (matric: string) => {
    const row = await find(matric);
    if (!row) throw new ApiError(404, 'NOT_FOUND', `INTEGRITY-ERROR: Student ${matric} not found`);
    return row;
  };
  const fields = (input: unknown) => {
    const body = object(input);
    return {
      matricNo: text(body, 'matricNo'), fulLname: text(body, 'fullName'), Programme: text(body, 'programme'),
      level: integer(body, 'level'), deptID: linkedId(body, 'department'), cenID: linkedId(body, 'college'),
      DeptCode: text(body, 'departmentCode'),
    };
  };

  const requireSameCollege = async (departmentId: number | null | undefined, collegeId: number | null | undefined) => {
    if (departmentId == null || collegeId == null) return;
    const owner = await collegeOfDepartment(db, departmentId);
    if (owner !== null && owner !== collegeId) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'That department is not in the chosen college.');
    }
  };

  // A college rep sees the college; a department rep sees the department.
  const scopeOf = (actor: Actor) => {
    if (universityWide(actor)) return 'all' as const;
    const college = repCollege(actor);
    if (college !== null) return { column: 'cenID' as const, id: college };
    if (actor.departmentId !== null) return { column: 'deptID' as const, id: actor.departmentId };
    return null;
  };

  app.get('/student/get', allow('students.read'), async (request) => {
    const scope = scopeOf(request.actor!);
    if (!scope) return [];
    let query = select().orderBy('matricNo');
    if (scope !== 'all') query = query.where(scope.column, '=', scope.id);
    return query.execute();
  });

  app.post('/student/post', allow('students.write'), async (request) => {
    const values = fields(request.body);
    check('student', values);
    const { matricNo, cenID } = values;
    if (cenID == null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Student MUST be assigned to a College (cenID)');
    }
    if (matricNo == null) throw missing();
    if (await find(matricNo)) {
      throw new ApiError(409, 'CONFLICT', `INTEGRITY-ERROR: Student with Matric No ${matricNo} already exists.`);
    }
    const context = await change(request);
    await requireScope(db, context.actor, values.deptID, cenID);
    await requireTarget(db, context.actor, values.deptID, cenID);
    await requireSameCollege(values.deptID, cenID);
    let code = values.DeptCode;
    if (code == null && values.deptID != null) {
      code = (await db.selectFrom('department').select('Code').where('ID', '=', values.deptID).executeTakeFirst())?.Code;
    }
    await insertRow(db, context, {
      matricNo, cenID, fulLname: values.fulLname ?? null, Programme: values.Programme ?? null,
      level: values.level ?? null, deptID: values.deptID ?? null, DeptCode: code ?? null,
    }, matricNo);
    return 'Student added successfully';
  });

  app.put<ByMatric>('/student/update/*', allow('students.write'), async (request) => {
    const values = fields(request.body);
    check('student', values);
    const current = await existing(request.params['*']);
    const context = await change(request);
    await requireScope(db, context.actor, current.departmentId, current.collegeId);
    if (values.cenID != null || values.deptID != null) {
      await requireTarget(db, context.actor, values.deptID, values.cenID);
    }
    if (values.matricNo != null && values.matricNo !== current.matricNo) {
      throw new ApiError(400, 'BAD_REQUEST', 'A matric number cannot be changed.');
    }
    // Records that already disagree can still have other fields edited.
    const department = values.deptID ?? current.departmentId;
    const college = values.cenID ?? current.collegeId;
    if (department !== current.departmentId || college !== current.collegeId) {
      await requireSameCollege(department, college);
    }
    const { matricNo: _matric, DeptCode: _code, ...changes } = values;
    await updateRow(db, context, current.matricNo, given(changes));
    return existing(current.matricNo);
  });

  app.delete<ByMatric>('/student/delete/*', allow('students.delete'), async (request) => {
    const current = await existing(request.params['*']);
    const context = await change(request);
    await requireScope(db, context.actor, current.departmentId, current.collegeId);
    await db.transaction().execute(async (trx) => {
      const id = current.matricNo;
      const before = await trx.selectFrom('student').selectAll().where('matricNo', '=', id).executeTakeFirst();
      await trx.deleteFrom('registration').where('matricNo', '=', id).execute();
      await trx.deleteFrom('student').where('matricNo', '=', id).execute();
      await audit(trx, request, context.actor, { action: 'delete', type: 'student', id, before });
    });
    return 'Student deleted successfully';
  });
}
