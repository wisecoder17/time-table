// The exam calendar and the excluded periods. Periods are numbered from 0,
// starting on the Monday of the week that holds the start date.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { audit } from '../../db/audit.js';
import { localDateTime } from '../../db/dates.js';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';
import { utcNow } from '../../db/write.js';
import { flag, integer, object, pathId, text, unreadable } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';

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

const snapshotRow = (db: Db, id: number) =>
  db.selectFrom('period_exclusion_snapshots').selectAll().where('id', '=', id).executeTakeFirst();

const activeIds = async (db: Db, settingsId: number) =>
  (await db.selectFrom('period_exclusion_snapshots').select('id')
    .where('general_settings_id', '=', settingsId).where('is_active', '=', 1).execute()).map((row) => row.id);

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

  app.get<Query>('/api/periods/mapping', { ...valid, ...allow('cycle.read') }, async (request) => {
    const settings = await settingsFor(request.query.settingsId);
    return settings ? periodMapping(settings) : EMPTY;
  });

  app.get<Query>('/api/periods/exclusions/active', { ...valid, ...allow('cycle.read') }, async (request, reply) => {
    const settings = await settingsFor(request.query.settingsId);
    if (!settings) return nothing(reply);
    const row = await db
      .selectFrom('period_exclusion_snapshots').selectAll()
      .where('general_settings_id', '=', settings.id).where('is_active', '=', 1)
      .executeTakeFirst();
    return row ? snapshotDto(row) : nothing(reply);
  });

  app.get<Query>('/api/periods/exclusions/history', { ...valid, ...allow('cycle.history') }, async (request) => {
    const settings = await settingsFor(request.query.settingsId);
    if (!settings) return [];
    const rows = await db
      .selectFrom('period_exclusion_snapshots').selectAll()
      .where('general_settings_id', '=', settings.id).orderBy('created_at', 'desc')
      .execute();
    return rows.map(snapshotDto);
  });

  const invalid = (message: string) => new ApiError(400, 'INVALID_ARGUMENT', message);

  app.post<Query>('/api/periods/exclusions', { ...valid, ...allow('cycle.write') }, async (request, reply) => {
    const body = object(request.body);
    const name = text(body, 'name') ?? null;
    const sent = body.excludedPeriods ?? [];
    if (!Array.isArray(sent)) throw unreadable();
    const excluded = sent.map((value) => {
      const period = integer({ value }, 'value');
      if (period === null || period === undefined) throw unreadable();
      return period;
    });
    const active = flag(body, 'setAsActive') === 1;
    const settings = await settingsFor(request.query.settingsId);
    if (!settings) return reply.code(400).type('text/plain;charset=UTF-8').send('GeneralSettings not found');
    const actor = request.actor!;
    if (!name || name.trim() === '') throw invalid('Snapshot name is required');
    const negative = excluded.find((period) => period < 0);
    if (negative !== undefined) throw invalid(`Period index cannot be negative: ${negative}`);
    if (new Set(excluded).size !== excluded.length) throw invalid('Duplicate period indices detected');

    // Periods outside the exam window are always excluded.
    const locked = (periodMapping(settings).periods ?? []).filter((p) => p.isSystemLocked).map((p) => p.periodIndex);
    const all = [...new Set([...excluded, ...locked])].sort((a, b) => a - b);

    const id = await db.transaction().execute(async (trx) => {
      const replaced = active ? await activeIds(trx, settings.id) : [];
      if (active) {
        await trx.updateTable('period_exclusion_snapshots').set({ is_active: 0 })
          .where('general_settings_id', '=', settings.id).execute();
      }
      const result = await trx.insertInto('period_exclusion_snapshots').values({
        general_settings_id: settings.id, name, excluded_periods: all.join(','), is_active: active ? 1 : 0,
        created_by: actor.username, created_at: utcNow(),
      } as never).executeTakeFirstOrThrow();
      const newId = Number(result.insertId);
      await audit(trx, request, actor, {
        action: 'create', type: 'period_exclusion_snapshots', id: newId,
        after: { ...(await snapshotRow(trx, newId)), replaced },
      });
      return newId;
    });
    return { id };
  });

  app.put<{ Params: { id: string } }>('/api/periods/exclusions/:id/activate', allow('cycle.write'), async (request) => {
    const id = pathId(request.params.id);
    const { actor } = request;
    const snapshot = await snapshotRow(db, id);
    if (!snapshot) throw new ApiError(404, 'NOT_FOUND', 'INTEGRITY-ERROR: Snapshot not found');
    await db.transaction().execute(async (trx) => {
      const replaced = await activeIds(trx, snapshot.general_settings_id);
      await trx.updateTable('period_exclusion_snapshots').set({ is_active: 0 })
        .where('general_settings_id', '=', snapshot.general_settings_id).execute();
      await trx.updateTable('period_exclusion_snapshots').set({ is_active: 1 }).where('id', '=', id).execute();
      await audit(trx, request, actor, {
        action: 'activate', type: 'period_exclusion_snapshots', id,
        before: { ...snapshot, replaced }, after: await snapshotRow(trx, id),
      });
    });
    return { message: 'Snapshot activated' };
  });
}
