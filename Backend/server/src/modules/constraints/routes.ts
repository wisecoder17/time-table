import type { FastifyInstance } from 'fastify';
import { offsetDateTime } from '../../db/dates.js';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';
import { getActor } from '../../plugins/actor.js';
import { denied } from '../../plugins/errors.js';

const dto = (row: Database['constraint_table']) => ({
  id: row.id,
  name: row.name,
  date: offsetDateTime(row.record_date),
  periodIncE: row.period_inc_e,
  periodExcE: row.period_exc_e,
  venueIncE: row.venue_inc_e,
  venueExcE: row.venue_exc_e,
  periodIncV: row.period_inc_v,
  periodExcV: row.period_exc_v,
  examWAftE: row.exam_w_aft_e,
  examWCoinE: row.exam_w_coin_e,
  examExcE: row.exam_exc_e,
  frontLE: row.front_l_e,
  staffOmit: row.staff_omit,
  staffPeriodExcl: row.staff_period_excl,
});

export function constraintRoutes(app: FastifyInstance, db: Db) {
  app.get('/constraint/get/latest', async (_request, reply) => {
    const row = await db.selectFrom('constraint_table').selectAll().orderBy('id', 'desc').limit(1).executeTakeFirst();
    return row ? dto(row) : reply.code(200).send();
  });

  app.get('/constraint/history', async (request) => {
    const actor = await getActor(db, request);
    if (actor?.role !== 'AD') throw denied();
    const rows = await db.selectFrom('constraint_table').selectAll().orderBy('record_date', 'desc').orderBy('id').execute();
    return rows.map(dto);
  });
}
