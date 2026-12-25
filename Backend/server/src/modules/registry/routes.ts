// Colleges, departments, programmes, courses, students, staff and venues.
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';
import { getActor, type Actor } from '../../plugins/actor.js';

export function registryRoutes(app: FastifyInstance, db: Db) {
  const colleges = async () =>
    db.selectFrom('centre').select(['id', 'Code as code', 'name', 'type', 'state']).orderBy('id').execute();
  app.get('/centre/get', colleges);
  app.get('/college/get', colleges);

  app.get('/department/get', async (request) => {
    const actor = await getActor(db, request);
    if (!actor || (actor.role !== 'AD' && actor.collegeId === null)) return [];
    let query = db
      .selectFrom('department')
      .select(['ID as id', 'Code as code', 'Name as name', 'CollegeID as centreId'])
      .orderBy('ID');
    if (actor.role !== 'AD') query = query.where('CollegeID', '=', actor.collegeId!);
    return query.execute();
  });

  app.get('/program/get', async () =>
    db
      .selectFrom('program')
      .select([
        'ID as id', 'DeptID as departmentId', 'code', 'Name as name', 'Duration as duration',
        'TCompU as totalCompulsoryUnits', 'TReqU as totalRequiredUnits', 'MinEU as minElectiveUnits',
        'EntryReq as entryRequirements',
      ])
      .orderBy('ID')
      .execute(),
  );

  app.get('/course/get', async () => {
    const rows = await db.selectFrom('course').selectAll().orderBy('code').execute();
    return rows.map((row) => ({
      id: row.code, code: row.code, title: row.title, unit: row.unit, semester: row.semester,
      enrollmentCount: row.enCount,
    }));
  });

  // A college rep sees the college; a department rep or staff member sees the department.
  const studentScope = (actor: Actor) => {
    if (actor.role === 'AD') return 'all' as const;
    if (actor.role === 'CR' && actor.collegeId !== null) return { column: 'cenID' as const, id: actor.collegeId };
    if (actor.departmentId !== null) return { column: 'deptID' as const, id: actor.departmentId };
    return null;
  };

  app.get('/student/get', async (request) => {
    const actor = await getActor(db, request);
    const scope = actor && studentScope(actor);
    if (!scope) return [];
    let query = db.selectFrom('student').selectAll().orderBy('matricNo');
    if (scope !== 'all') query = query.where(scope.column, '=', scope.id);
    const rows = await query.execute();
    return rows.map((row) => ({
      id: row.matricNo, matricNo: row.matricNo, fullName: row.fulLname, level: row.level,
      departmentId: row.deptID, collegeId: row.cenID, programme: row.Programme,
    }));
  });

  // Staff belong to a college, so a department actor sees that department's college.
  const staffCollege = async (actor: Actor) => {
    if (actor.role === 'CR' && actor.collegeId !== null) return actor.collegeId;
    if (actor.departmentId === null) return null;
    const department = await db
      .selectFrom('department').select('CollegeID').where('ID', '=', actor.departmentId).executeTakeFirst();
    return department?.CollegeID ?? null;
  };

  app.get('/staff/get', async (request) => {
    const actor = await getActor(db, request);
    if (!actor) return [];
    let query = db.selectFrom('staffmc').selectAll().orderBy('serial');
    if (actor.role !== 'AD') {
      const collegeId = await staffCollege(actor);
      if (collegeId === null) return [];
      query = query.where('CollegeID', '=', collegeId);
    }
    const rows = await query.execute();
    return rows.map((row) => ({
      id: row.serial, staffId: row.StaffID, title: row.Title, surname: row.Surname, firstname: row.FirstName,
      middlename: row.MiddleName, statusId: row.StatusID, inUse: row.InUse === 1, dutyCount: row.DutyCount,
      collegeId: row.CollegeID,
    }));
  });

  app.get('/venue/get', async () =>
    db
      .selectFrom('venue')
      .select([
        'ID as id', 'cenID as centreId', 'vCode as venueCode', 'Name as name', 'Capacity as capacity',
        'Type as type', 'Preference as preference', 'actualcap as actualCapacity', 'InUse as inUse',
      ])
      .orderBy('ID')
      .execute(),
  );
}
