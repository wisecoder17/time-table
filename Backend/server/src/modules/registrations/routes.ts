import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../../db/index.js';
import { deleteRow, given, insertRow, updateRow, utcNow } from '../../db/write.js';
import { repCollege, requireScope, universityWide } from '../../plugins/access.js';
import { integer, link, missing, object, pathId, text, type Body } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import type { Actor } from '../../plugins/actor.js';
import { allow } from '../../plugins/permissions.js';

type ById = { Params: { id: string } };

const invalid = (message: string) => new ApiError(400, 'INVALID_ARGUMENT', `DIV-VIOLATION: ${message}`);
const notFound = (message: string) => new ApiError(404, 'NOT_FOUND', `INTEGRITY-ERROR: ${message}`);
const conflict = (message: string) => new ApiError(409, 'CONFLICT', `BUSINESS-RULE-VIOLATION: ${message}`);

/** A linked student or course, named by its own key. */
const reference = (body: Body, field: string, key: string) => {
  const linked = link(body, field);
  return linked ? (text(linked, key) ?? null) : null;
};

export function registrationRoutes(app: FastifyInstance, db: Db) {
  const change = async (request: FastifyRequest, table: string, key: string) => ({
    request, actor: request.actor, table, key,
  });
  const student = async (matric: string) => {
    const row = await db
      .selectFrom('student').select(['matricNo', 'cenID', 'deptID']).where('matricNo', '=', matric).executeTakeFirst();
    if (!row) throw notFound(`Student not found with Matric No: ${matric}`);
    return row;
  };
  const enrolled = async (matric: string, session: string | null, semester: number | null) =>
    Boolean(
      await db
        .selectFrom('student_semester_registration').select('id')
        .where('student_id', '=', matric).where('session', '=', session!).where('semester', '=', semester!)
        .executeTakeFirst(),
    );

  const courseRegistration = () =>
    db.selectFrom('registration')
      .select(['regIDMC as id', 'matricNo as studentId', 'courseCode as courseId', 'session', 'semester']);
  const existingCourse = async (id: number) => {
    const row = await courseRegistration().where('regIDMC', '=', id).executeTakeFirst();
    if (!row) throw notFound(`Registration record ${id} not found`);
    return row;
  };
  const semesterRegistration = () =>
    db.selectFrom('student_semester_registration')
      .select(['id', 'student_id as studentId', 'session', 'semester', 'level']);
  const existingSemester = async (id: number) => {
    const row = await semesterRegistration().where('id', '=', id).executeTakeFirst();
    if (!row) throw notFound(`Enrollment record ${id} not found`);
    return row;
  };

  app.post('/registration/post', allow('students.write'), async (request) => {
    const body = object(request.body);
    const matric = reference(body, 'student', 'matricNo');
    const code = reference(body, 'course', 'code');
    const session = text(body, 'session') ?? null;
    const semester = integer(body, 'semester') ?? null;
    const level = integer(body, 'level') ?? null;
    const reference_ = integer(body, 'internalReferenceId') ?? null;
    if (matric === null) throw invalid('Student Matric No is mandatory');
    if (code === null) throw invalid('Course Code is mandatory');
    if (!session) throw invalid('Academic Session is required for registration');
    if (semester !== 1 && semester !== 2) throw invalid('Invalid Semester (Must be 1 or 2)');
    const found = await student(matric);
    const course = await db.selectFrom('course').select('code').where('code', '=', code).executeTakeFirst();
    if (!course) throw notFound(`Course not found with code: ${code}`);
    const context = await change(request, 'registration', 'regIDMC');
    await requireScope(db, context.actor, found.deptID, found.cenID);
    if (!(await enrolled(found.matricNo, session, semester))) {
      throw conflict(`Enrollment-First Violation. Student ${found.matricNo} must enroll for ${session} (Sem ${semester}) before registering for courses.`);
    }
    const duplicate = await db
      .selectFrom('registration').select('regIDMC')
      .where('matricNo', '=', found.matricNo).where('courseCode', '=', course.code)
      .where('session', '=', session).where('semester', '=', semester)
      .executeTakeFirst();
    if (duplicate) throw conflict('Duplicate Course Registration detected.');
    if (reference_ === null) throw missing();
    await insertRow(db, context, {
      centreID: found.cenID, ID: reference_, session, semester, level,
      matricNo: found.matricNo, courseCode: course.code,
    });
    return 'Registration successful';
  });

  app.put<ById>('/registration/update/:id', allow('students.write'), async (request) => {
    const id = pathId(request.params.id);
    const body = object(request.body);
    const session = text(body, 'session') ?? null;
    const semester = integer(body, 'semester') ?? null;
    const current = await existingCourse(id);
    const found = await student(current.studentId);
    const context = await change(request, 'registration', 'regIDMC');
    await requireScope(db, context.actor, found.deptID, found.cenID);
    if ((session !== current.session || semester !== current.semester)
      && !(await enrolled(found.matricNo, session, semester))) {
      throw conflict('Target session/semester lacks enrollment.');
    }
    await updateRow(db, context, id, { session, semester });
    return existingCourse(id);
  });

  app.delete<ById>('/registration/delete/:id', allow('students.write'), async (request) => {
    const id = pathId(request.params.id);
    const found = await student((await existingCourse(id)).studentId);
    const context = await change(request, 'registration', 'regIDMC');
    await requireScope(db, context.actor, found.deptID, found.cenID);
    await deleteRow(db, context, id);
    return 'Registration deleted successfully';
  });

  app.post('/sem/reg', allow('students.write'), async (request) => {
    const body = object(request.body);
    const matric = reference(body, 'student', 'matricNo');
    const session = text(body, 'session') ?? null;
    const semester = integer(body, 'semester') ?? null;
    const level = integer(body, 'level') ?? null;
    if (matric === null) throw invalid('Student Matric No is mandatory for enrollment');
    const found = await student(matric);
    const context = await change(request, 'student_semester_registration', 'id');
    await requireScope(db, context.actor, found.deptID, found.cenID);
    if (await enrolled(found.matricNo, session, semester)) {
      throw conflict('Student is already enrolled for this session and semester.');
    }
    await insertRow(db, context, { student_id: found.matricNo, session, semester, level, created_at: utcNow() });
    return 'Student semester registered successfully';
  });

  app.put<ById>('/sem/update/:id', allow('students.write'), async (request) => {
    const id = pathId(request.params.id);
    const body = object(request.body);
    const changes = given({ session: text(body, 'session'), semester: integer(body, 'semester'), level: integer(body, 'level') });
    const found = await student((await existingSemester(id)).studentId);
    const context = await change(request, 'student_semester_registration', 'id');
    await requireScope(db, context.actor, found.deptID, found.cenID);
    await updateRow(db, context, id, changes);
    return existingSemester(id);
  });

  app.delete<ById>('/sem/delete/:id', allow('students.write'), async (request) => {
    const id = pathId(request.params.id);
    const found = await student((await existingSemester(id)).studentId);
    const context = await change(request, 'student_semester_registration', 'id');
    await requireScope(db, context.actor, found.deptID, found.cenID);
    await deleteRow(db, context, id);
    return 'Student semester registration deleted successfully';
  });

  // A rep sees the registrations of the students they can see.
  const visible = (actor: Actor) => {
    let query = db.selectFrom('student').select('matricNo');
    const college = repCollege(actor);
    if (college !== null) query = query.where('cenID', '=', college);
    else query = query.where('deptID', '=', actor.departmentId ?? -1);
    return query;
  };

  app.get('/registration/get', allow('students.read'), async (request) => {
    let query = courseRegistration().orderBy('regIDMC');
    if (!universityWide(request.actor)) query = query.where('matricNo', 'in', visible(request.actor!));
    return query.execute();
  });

  app.get('/sem/get', allow('students.read'), async (request) => {
    let query = semesterRegistration().orderBy('id');
    if (!universityWide(request.actor)) query = query.where('student_id', 'in', visible(request.actor!));
    return query.execute();
  });
}
