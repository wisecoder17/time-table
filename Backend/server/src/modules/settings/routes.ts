// General, output, examination and optimisation settings.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { offsetDateTime } from '../../db/dates.js';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';
import { insertRow, utcNow } from '../../db/write.js';
import { flag as bit, integer, object, text, unreadable, type Body } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

export const generalDto = (row: Database['general_settings']) => ({
  id: row.id,
  description: row.description,
  daysPerWeek: row.days_per_week,
  periodsPerDay: row.periods_per_day,
  semester: row.semester,
  session: row.session,
  startDate: row.start_date,
  endDate: row.end_date,
  examCategory: row.exam_category,
  campusType: row.campus_type,
  examLevel: row.exam_level,
  examWeeks: row.exam_weeks,
});

const outputDto = (row: Database['output_tab']) => ({
  id: row.id,
  invigilatorRatio: row.invigilator_ratio,
  invigilatorSpecialRatio: row.invigilator_special_ratio,
  venueAlg: row.venue_alg,
  venueAlgOrder: row.venue_alg_order,
  mixExams: row.mix_exams,
  moreSpace: row.more_space,
  leFullyInV: row.le_fullyinV,
  useHalfVenue: row.use_half_venue,
  selectStaffRandom: row.select_staff_random,
  useStaffIds: row.use_staff_ids,
  updateStaffDuty: row.update_staff_duty,
  skipWeek: row.skip_week,
  genSittingArr: row.gen_sitting_arr,
  saveFile: row.save_file,
  saveToDb: row.save_to_db,
  createdAt: offsetDateTime(row.created_at),
});

const OUTPUT_FIELDS = {
  invigilatorRatio: 'invigilator_ratio', invigilatorSpecialRatio: 'invigilator_special_ratio', venueAlg: 'venue_alg',
  venueAlgOrder: 'venue_alg_order', mixExams: 'mix_exams', moreSpace: 'more_space', leFullyInV: 'le_fullyinV',
  useHalfVenue: 'use_half_venue', selectStaffRandom: 'select_staff_random', useStaffIds: 'use_staff_ids',
  updateStaffDuty: 'update_staff_duty', skipWeek: 'skip_week', genSittingArr: 'gen_sitting_arr',
  saveFile: 'save_file', saveToDb: 'save_to_db',
};

/** An instant sent as "2032-03-03", a date-time with an offset, or milliseconds. */
function instant(body: Body, field: string): Date | null {
  const value = body[field];
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number') throw unreadable();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw unreadable();
  return date;
}

/** The calendar date the instant falls on here, which is what the column keeps. */
const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const flag = (value: number | null) => (value === null ? null : value !== 0);

export function settingsRoutes(app: FastifyInstance, db: Db) {
  app.get('/settings/general', allow('signed-in'), async (_request, reply) => {
    const row = await db.selectFrom('general_settings').selectAll().orderBy('id', 'desc').limit(1).executeTakeFirst();
    return row ? generalDto(row) : reply.code(200).send();
  });

  app.get('/settings/general/history', allow('cycle.history'), async () =>
    (await db.selectFrom('general_settings').selectAll().orderBy('id', 'desc').execute()).map(generalDto),
  );

  app.get('/output/get', allow('cycle.read'), async (_request, reply) => {
    const row = await db.selectFrom('output_tab').selectAll().orderBy('id', 'desc').limit(1).executeTakeFirst();
    return row ? outputDto(row) : reply.code(200).send();
  });

  app.get('/output/history', allow('cycle.history'), async () =>
    (await db.selectFrom('output_tab').selectAll().orderBy('id').execute()).map(outputDto),
  );

  app.get('/examtab/get', allow('cycle.read'), async () => {
    const rows = await db.selectFrom('examtab').selectAll().orderBy('id').execute();
    return rows.map((row) => ({
      id: row.id, schedulePolicy: row.schedule_policy, maxExaml: row.max_examl, minExaml: row.min_examl,
      createdAt: offsetDateTime(row.created_at),
    }));
  });

  app.get('/optimization/get', allow('cycle.read'), async () => {
    const rows = await db.selectFrom('optimization_settings').selectAll().orderBy('id').execute();
    return rows.map((row) => ({
      id: row.id, displayProgress: flag(row.display_progress), optTime: row.opt_time,
      optCycleCount: row.opt_cycle_count, examWeightTime: flag(row.exam_weight_time),
      examWeightCycle: flag(row.exam_weight_cycle), createdAt: offsetDateTime(row.created_at),
    }));
  });

  const save = async (request: FastifyRequest, table: string, values: Record<string, unknown>) => {
    const { actor } = request;
    return insertRow(db, { request, actor, table, key: 'id' }, values);
  };

  app.post('/settings/general', allow('cycle.write'), async (request) => {
    const body = object(request.body);
    const start = instant(body, 'startDate');
    const end = instant(body, 'endDate');
    // A field left out takes its usual value; one sent as null is stored as null.
    const or = <T>(field: string, value: T, usual: T) => (field in body ? value : usual);
    const values = {
      description: text(body, 'description') ?? null,
      days_per_week: or('daysPerWeek', integer(body, 'daysPerWeek') ?? null, 5),
      periods_per_day: or('periodsPerDay', integer(body, 'periodsPerDay') ?? null, 3),
      semester: integer(body, 'semester') ?? null,
      session: text(body, 'session') ?? null,
      exam_category: integer(body, 'examCategory') ?? null,
      campus_type: integer(body, 'campusType') ?? null,
      exam_level: or('examLevel', text(body, 'examLevel') ?? null, '100,200,300,400,500'),
      exam_weeks: or('examWeeks', integer(body, 'examWeeks') ?? null, 2),
    };
    const { actor } = request;
    if (!start || !end) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'DIV-VIOLATION: Exam start and end dates are required.');
    }
    if (end < start) throw new ApiError(400, 'INVALID_ARGUMENT', 'The exam end date is before the start date.');
    check('settings', values);
    const id = await insertRow(db, { request, actor, table: 'general_settings', key: 'id' }, {
      ...values, start_date: localDate(start), end_date: localDate(end),
    });
    const row = await db.selectFrom('general_settings').selectAll().where('id', '=', Number(id)).executeTakeFirstOrThrow();
    const sent = (date: Date) => date.toISOString().replace('Z', '+00:00');
    return { ...generalDto(row), startDate: sent(start), endDate: sent(end) };
  });

  app.post('/output/save', allow('cycle.write'), async (request) => {
    const body = object(request.body);
    const values: Record<string, unknown> = { created_at: utcNow() };
    for (const [field, column] of Object.entries(OUTPUT_FIELDS)) values[column] = integer(body, field) ?? null;
    await save(request, 'output_tab', values);
    return 'Output settings saved';
  });

  app.post('/examtab/post', allow('cycle.write'), async (request) => {
    const body = object(request.body);
    await save(request, 'examtab', {
      schedule_policy: integer(body, 'schedulePolicy') ?? null,
      max_examl: integer(body, 'maxExaml') ?? null,
      min_examl: integer(body, 'minExaml') ?? null,
      created_at: utcNow(),
    });
    return 'Exam tab settings saved';
  });

  app.post('/optimization/save', allow('cycle.write'), async (request) => {
    const body = object(request.body);
    await save(request, 'optimization_settings', {
      display_progress: bit(body, 'displayProgress') ?? null,
      opt_time: text(body, 'optTime') ?? null,
      opt_cycle_count: integer(body, 'optCycleCount') ?? null,
      exam_weight_time: bit(body, 'examWeightTime') ?? null,
      exam_weight_cycle: bit(body, 'examWeightCycle') ?? null,
      created_at: utcNow(),
    });
    return 'Optimization settings saved';
  });
}
