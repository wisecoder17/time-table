import type { FastifyInstance } from 'fastify';
import { offsetDateTime } from '../../db/dates.js';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';
import { insertRow, utcNow } from '../../db/write.js';
import { requireAdmin } from '../../plugins/access.js';
import { getActor } from '../../plugins/actor.js';
import { object, text, unreadable } from '../../plugins/body.js';
import { denied } from '../../plugins/errors.js';

const RULES = {
  periodIncE: 'period_inc_e', periodExcE: 'period_exc_e', venueIncE: 'venue_inc_e', venueExcE: 'venue_exc_e',
  periodIncV: 'period_inc_v', periodExcV: 'period_exc_v', examWAftE: 'exam_w_aft_e', examWCoinE: 'exam_w_coin_e',
  examExcE: 'exam_exc_e', frontLE: 'front_l_e', staffOmit: 'staff_omit', staffPeriodExcl: 'staff_period_excl',
};

/** The name a set of rules gets when it is sent blank, e.g. "Snapshot Fri Dec 25 06:00:00 WAT 2026". */
function datedName(now = new Date()) {
  const [day, month, date, year, time] = now.toString().split(' ');
  // "West Africa Standard Time" is written "WAT".
  const zone = /\((.*)\)/.exec(now.toString())![1]!.replace(/ Standard| Daylight/, '').split(' ').map((w) => w[0]).join('');
  return `Snapshot ${day} ${month} ${date} ${time} ${zone} ${year}`;
}

const storedTime = (value: unknown) => {
  if (value === undefined || value === null) return utcNow();
  const date = new Date(value as string | number);
  if (Number.isNaN(date.getTime())) throw unreadable();
  return date.toISOString().slice(0, 19).replace('T', ' ');
};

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

  app.post('/constraint/add', async (request) => {
    const body = object(request.body);
    const sent = 'name' in body ? (text(body, 'name') ?? '') : 'Untitled Snapshot';
    const values: Record<string, unknown> = {
      name: sent.trim() === '' ? datedName() : sent,
      record_date: storedTime(body.recordDate),
    };
    for (const [field, column] of Object.entries(RULES)) values[column] = text(body, field) ?? null;
    const actor = await getActor(db, request);
    requireAdmin(actor);
    await insertRow(db, { request, actor, table: 'constraint_table', key: 'id' }, values);
    return 'Constraints saved successfully';
  });
}
