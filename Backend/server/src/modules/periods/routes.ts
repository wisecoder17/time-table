// The exam calendar and the excluded periods. Periods are numbered from 0,
// starting on the Monday of the week that holds the start date.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { localDateTime } from '../../db/dates.js';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';

const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DAY_MS = 86_400_000;

const EMPTY = {
  totalPeriods: null, daysPerWeek: null, periodsPerDay: null, startDate: null, endDate: null, periods: null,
};

export function periodMapping(settings: Database['general_settings']) {
  const { start_date: startDate, end_date: endDate } = settings;
  if (startDate === null || endDate === null) return EMPTY;
  const periodsPerDay = settings.periods_per_day;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  const weekday = (time: number) => new Date(time).getUTCDay();

  let day = start;
  while (weekday(day) !== 1) day -= DAY_MS;

  const periods = [];
  let weekNumber = 1;
  while (day <= end || weekday(day) !== 1) {
    for (let periodOfDay = 1; periodOfDay <= periodsPerDay; periodOfDay++) {
      periods.push({
        periodIndex: periods.length,
        displayIndex: periods.length + 1,
        date: new Date(day).toISOString().slice(0, 10),
        dayOfWeek: DAYS[weekday(day)],
        weekNumber,
        periodOfDay,
        isSystemLocked: day < start || day > end,
      });
    }
    if (weekday(day) === 0) weekNumber++;
    day += DAY_MS;
  }
  return {
    totalPeriods: periods.length, daysPerWeek: settings.days_per_week, periodsPerDay, startDate, endDate, periods,
  };
}

const snapshotDto = (row: Database['period_exclusion_snapshots']) => ({
  id: row.id,
  generalSettingsId: row.general_settings_id,
  name: row.name,
  excludedPeriods: row.excluded_periods.split(',').map((item) => item.trim()).filter(Boolean).map(Number),
  isActive: row.is_active === 1,
  createdBy: row.created_by,
  createdAt: localDateTime(row.created_at),
});

type Query = { Querystring: { settingsId?: string } };

export function periodRoutes(app: FastifyInstance, db: Db) {
  const settingsFor = async (settingsId: string | undefined) => {
    let query = db.selectFrom('general_settings').selectAll();
    query = settingsId === undefined || settingsId === ''
      ? query.orderBy('id', 'desc')
      : query.where('id', '=', Number(settingsId));
    return query.limit(1).executeTakeFirst();
  };
  const nothing = (reply: FastifyReply) => reply.code(200).send();

  const valid = {
    schema: { querystring: { type: 'object', properties: { settingsId: { type: 'string', pattern: '^\\d*$' } } } },
  };

  app.get<Query>('/api/periods/mapping', valid, async (request) => {
    const settings = await settingsFor(request.query.settingsId);
    return settings ? periodMapping(settings) : EMPTY;
  });

  app.get<Query>('/api/periods/exclusions/active', valid, async (request, reply) => {
    const settings = await settingsFor(request.query.settingsId);
    if (!settings) return nothing(reply);
    const row = await db
      .selectFrom('period_exclusion_snapshots').selectAll()
      .where('general_settings_id', '=', settings.id).where('is_active', '=', 1)
      .executeTakeFirst();
    return row ? snapshotDto(row) : nothing(reply);
  });

  app.get<Query>('/api/periods/exclusions/history', valid, async (request) => {
    const settings = await settingsFor(request.query.settingsId);
    if (!settings) return [];
    const rows = await db
      .selectFrom('period_exclusion_snapshots').selectAll()
      .where('general_settings_id', '=', settings.id).orderBy('created_at', 'desc')
      .execute();
    return rows.map(snapshotDto);
  });
}
