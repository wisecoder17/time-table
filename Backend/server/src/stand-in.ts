// Plays the generator's part until the real one is connected: takes a waiting run,
// reports while "working", then finishes it with a MADE-UP timetable for trying the
// screens. It checks no clashes or capacities: never run it against real data.
//   STAND_IN_SECONDS  how long a run takes (default 20)
//   STAND_IN_FAIL=1   end each run as failed
import { sql } from 'kysely';
import { loadConfig } from './config.js';
import { createDb, type Db } from './db/index.js';
import { periodMapping } from './modules/periods/routes.js';

const db = createDb(loadConfig().db);
const seconds = Number(process.env.STAND_IN_SECONDS ?? 20);
const fail = process.env.STAND_IN_FAIL === '1';
const now = sql<string>`UTC_TIMESTAMP()`;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Spreads the courses over the open periods and venues in turn. */
async function madeUp(trx: Db, runId: number) {
  const run = await trx.selectFrom('generation_run').select(['general_settings_id', 'exclusion_snapshot_id'])
    .where('id', '=', runId).executeTakeFirstOrThrow();
  const settings = await trx.selectFrom('general_settings').selectAll()
    .where('id', '=', run.general_settings_id ?? 0).executeTakeFirst();
  const snapshot = await trx.selectFrom('period_exclusion_snapshots').select('excluded_periods')
    .where('id', '=', run.exclusion_snapshot_id ?? 0).executeTakeFirst();
  const excluded = new Set((snapshot?.excluded_periods ?? '').split(',').filter((item) => item.trim()).map(Number));
  const periods = ((settings && periodMapping(settings).periods) || [])
    .filter((period) => !period.isSystemLocked && !excluded.has(period.periodIndex));
  const courses = await trx.selectFrom('course').select('code').orderBy('code').execute();
  const venues = await trx.selectFrom('venue').select('vCode').where('InUse', '=', 1).orderBy('vCode').execute();
  if (!periods.length || !venues.length) return;
  for (const [index, course] of courses.entries()) {
    await trx.insertInto('timetable_entry').values({
      run_id: runId, period: periods[index % periods.length]!.periodIndex,
      course_code: course.code, venue_code: venues[index % venues.length]!.vCode, students: null,
    }).execute();
  }
}

console.log('Stand-in generator waiting for runs. Its timetables are made up.');
for (;;) {
  const run = await db.selectFrom('generation_run').select('id').where('status', '=', 'queued').executeTakeFirst();
  if (!run) {
    await pause(2000);
    continue;
  }
  const claimed = await db.updateTable('generation_run').set({ status: 'running', started_at: now, heartbeat_at: now })
    .where('id', '=', run.id).where('status', '=', 'queued').executeTakeFirst();
  if (!claimed.numUpdatedRows) continue;
  console.log(`Run ${run.id} started`);
  let stopped = false;
  for (let elapsed = 0; elapsed < seconds && !stopped; elapsed += 2) {
    await pause(2000);
    const alive = await db.selectFrom('generation_run').select('id')
      .where('id', '=', run.id).where('status', '=', 'running').executeTakeFirst();
    stopped = !alive;
    if (alive) await db.updateTable('generation_run').set({ heartbeat_at: now }).where('id', '=', run.id).execute();
  }
  if (!stopped) {
    await db.transaction().execute(async (trx) => {
      const ended = await trx.updateTable('generation_run')
        .set({
          status: fail ? 'failed' : 'done', finished_at: now,
          message: fail
            ? 'Stand-in generator: failed on purpose.'
            : 'MADE-UP TIMETABLE from the stand-in generator, for testing only. No clashes were checked.',
        })
        .where('id', '=', run.id).where('status', '=', 'running').executeTakeFirst();
      // Cancelled at the last moment: write nothing.
      if (ended.numUpdatedRows && !fail) await madeUp(trx, run.id);
    });
  }
  console.log(`Run ${run.id} ${stopped ? 'was cancelled' : 'ended'}`);
}
