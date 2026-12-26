// Asking for a timetable. The generator is a separate system: the API only records
// a run, and the generator picks it up and reports on it (Database/generation_run.sql).
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { utcNow } from '../../db/write.js';
import { pathId } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';

type Query = { Querystring: { generalSettingsId?: string; constraintId?: string; exclusionSnapshotId?: string } };

/** A running generator reports at least every 20 seconds; after this it is given up. */
const SILENCE_SECONDS = 90;

const ALREADY = 'A run is already waiting or running. Cancel it before starting another.';

const giveUpOnSilentRuns = (db: Db) =>
  db
    .updateTable('generation_run')
    .set({ status: 'failed', finished_at: sql<string>`UTC_TIMESTAMP()`, message: 'The generator stopped responding.' })
    .where('status', '=', 'running')
    .where(sql<boolean>`heartbeat_at < UTC_TIMESTAMP() - INTERVAL ${sql.lit(SILENCE_SECONDS)} SECOND`)
    .execute();

/** The settings record the generator would take if none were named. */
const newest = async (db: Db, table: 'general_settings' | 'output_tab' | 'examtab' | 'optimization_settings') =>
  Number((await db.selectFrom(table).select('id').orderBy('id', 'desc').limit(1).executeTakeFirst())?.id) || null;

const latestRules = async (db: Db) =>
  Number((await db.selectFrom('constraint_table').select('id').orderBy('record_date', 'desc').limit(1)
    .executeTakeFirst())?.id) || null;

const activeExclusions = async (db: Db) =>
  Number((await db.selectFrom('period_exclusion_snapshots').select('id').where('is_active', '=', 1)
    .orderBy('id', 'desc').limit(1).executeTakeFirst())?.id) || null;

const utc = (stamp: string | null) => (stamp ? `${stamp.replace(' ', 'T')}Z` : null);

export function algorithmRoutes(app: FastifyInstance, db: Db) {
  app.post<Query>('/algorithm/trigger', allow('cycle.write'), async (request) => {
    const { generalSettingsId, constraintId, exclusionSnapshotId } = request.query;
    const [settings, rules, exclusions] = [generalSettingsId, constraintId, exclusionSnapshotId]
      .map((value) => (value ? pathId(value) : null));
    const { actor } = request;
    await giveUpOnSilentRuns(db);
    // Every record is named now, so a later save does not change what this run used.
    const run = {
      general_settings_id: settings ?? (await newest(db, 'general_settings')),
      constraint_id: rules ?? (await latestRules(db)),
      exclusion_snapshot_id: exclusions ?? (await activeExclusions(db)),
      output_id: await newest(db, 'output_tab'),
      exam_id: await newest(db, 'examtab'),
      optimization_id: await newest(db, 'optimization_settings'),
      requested_name: actor!.username,
      created_at: utcNow(),
    };
    try {
      await db.transaction().execute(async (trx) => {
        const { insertId } = await trx.insertInto('generation_run').values(run).executeTakeFirstOrThrow();
        await audit(trx, request, actor, {
          action: 'trigger', type: 'algorithm', id: Number(insertId),
          after: { generalSettingsId, constraintId, exclusionSnapshotId },
        });
      });
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw new ApiError(409, 'CONFLICT', ALREADY);
      throw error;
    }
    return { message: 'Algorithm started successfully', status: 'QUEUED' };
  });

  app.get('/runs', allow('cycle.read'), async () => {
    await giveUpOnSilentRuns(db);
    const rows = await db.selectFrom('generation_run').selectAll().orderBy('id', 'desc').limit(10).execute();
    return rows.map((row) => ({
      id: Number(row.id), status: row.status, requestedBy: row.requested_name, createdAt: utc(row.created_at),
      startedAt: utc(row.started_at), finishedAt: utc(row.finished_at), message: row.message,
    }));
  });

  app.post<{ Params: { id: string } }>('/runs/:id/cancel', allow('cycle.write'), async (request) => {
    const id = pathId(request.params.id);
    await db.transaction().execute(async (trx) => {
      const run = () => trx.selectFrom('generation_run').selectAll().where('id', '=', id);
      const before = await run().forUpdate().executeTakeFirst();
      if (!before) throw new ApiError(404, 'NOT_FOUND', `There is no run ${id}.`);
      if (before.status !== 'queued' && before.status !== 'running') {
        throw new ApiError(409, 'CONFLICT', `This run already ended (${before.status}).`);
      }
      await trx.updateTable('generation_run')
        .set({ status: 'cancelled', finished_at: utcNow(), message: `Cancelled by ${request.actor!.username}.` })
        .where('id', '=', id).execute();
      await audit(trx, request, request.actor, {
        action: 'update', type: 'generation_run', id, before, after: await run().executeTakeFirstOrThrow(),
      });
    });
    return { message: 'Run cancelled' };
  });
}
