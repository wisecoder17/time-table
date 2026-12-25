// Course changes are open to any caller, as before, until there is a sign-in.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../../db/index.js';
import { deleteRow, given, insertRow, updateRow } from '../../db/write.js';
import { integer, missing, object, text } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

type ById = { Params: { id: string } };

export function courseRoutes(app: FastifyInstance, db: Db) {
  const change = async (request: FastifyRequest) => ({
    request, actor: request.actor, table: 'course', key: 'code',
  });
  const dto = (row: { code: string; title: string | null; unit: number | null; semester: number | null; enCount: number | null }) => ({
    id: row.code, code: row.code, title: row.title, unit: row.unit, semester: row.semester, enrollmentCount: row.enCount,
  });
  const find = (code: string) => db.selectFrom('course').selectAll().where('code', '=', code).executeTakeFirst();
  const existing = async (code: string) => {
    const row = await find(code);
    if (!row) throw new ApiError(404, 'NOT_FOUND', `INTEGRITY-ERROR: Course ${code} not found`);
    return row;
  };
  const fields = (input: unknown) => {
    const body = object(input);
    return {
      code: text(body, 'code'), title: text(body, 'title'), unit: integer(body, 'unit'),
      semester: integer(body, 'semester'), enCount: integer(body, 'enrollmentCount'),
    };
  };

  app.get('/course/get', allow('signed-in'), async () => (await db.selectFrom('course').selectAll().orderBy('code').execute()).map(dto));

  app.post('/course/done', allow('courses.write'), async (request) => {
    const values = fields(request.body);
    check('course', values);
    const { code } = values;
    if (code == null) throw missing();
    if (await find(code)) {
      throw new ApiError(409, 'CONFLICT', `INTEGRITY-ERROR: Course with code ${code} already exists.`);
    }
    await insertRow(db, await change(request), {
      code, title: values.title ?? null, unit: values.unit ?? null, semester: values.semester ?? null,
      enCount: values.enCount ?? null,
    }, code);
    return 'Course added successfully';
  });

  app.put<ById>('/course/update/:id', allow('courses.write'), async (request) => {
    const values = fields(request.body);
    check('course', values);
    const current = await existing(request.params.id);
    if (values.code != null && values.code !== current.code) {
      throw new ApiError(400, 'BAD_REQUEST', 'A course code cannot be changed.');
    }
    const { code: _code, ...changes } = values;
    await updateRow(db, await change(request), current.code, given(changes));
    return dto(await existing(current.code));
  });

  app.delete<ById>('/course/delete/:id', allow('courses.write'), async (request) => {
    const current = await existing(request.params.id);
    await deleteRow(db, await change(request), current.code);
    return 'Course deleted successfully';
  });
}
