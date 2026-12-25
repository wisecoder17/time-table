// General, output, examination and optimisation settings.
import type { FastifyInstance } from 'fastify';
import { offsetDateTime } from '../../db/dates.js';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';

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

const flag = (value: number | null) => (value === null ? null : value !== 0);

export function settingsRoutes(app: FastifyInstance, db: Db) {
  app.get('/settings/general', async (_request, reply) => {
    const row = await db.selectFrom('general_settings').selectAll().orderBy('id', 'desc').limit(1).executeTakeFirst();
    return row ? generalDto(row) : reply.code(200).send();
  });

  app.get('/settings/general/history', async () =>
    (await db.selectFrom('general_settings').selectAll().orderBy('id', 'desc').execute()).map(generalDto),
  );

  app.get('/output/get', async (_request, reply) => {
    const row = await db.selectFrom('output_tab').selectAll().orderBy('id', 'desc').limit(1).executeTakeFirst();
    return row ? outputDto(row) : reply.code(200).send();
  });

  app.get('/output/history', async () =>
    (await db.selectFrom('output_tab').selectAll().orderBy('id').execute()).map(outputDto),
  );

  app.get('/examtab/get', async () => {
    const rows = await db.selectFrom('examtab').selectAll().orderBy('id').execute();
    return rows.map((row) => ({
      id: row.id, schedulePolicy: row.schedule_policy, maxExaml: row.max_examl, minExaml: row.min_examl,
      createdAt: offsetDateTime(row.created_at),
    }));
  });

  app.get('/optimization/get', async () => {
    const rows = await db.selectFrom('optimization_settings').selectAll().orderBy('id').execute();
    return rows.map((row) => ({
      id: row.id, displayProgress: flag(row.display_progress), optTime: row.opt_time,
      optCycleCount: row.opt_cycle_count, examWeightTime: flag(row.exam_weight_time),
      examWeightCycle: flag(row.exam_weight_cycle), createdAt: offsetDateTime(row.created_at),
    }));
  });
}
