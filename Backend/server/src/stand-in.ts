// Plays the generator's part until the real one is connected: takes a waiting run,
// reports while "working", then finishes it. Produces no timetable.
//   STAND_IN_SECONDS  how long a run takes (default 20)
//   STAND_IN_FAIL=1   end each run as failed
import { sql } from 'kysely';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';

const db = createDb(loadConfig().db);
const seconds = Number(process.env.STAND_IN_SECONDS ?? 20);
const fail = process.env.STAND_IN_FAIL === '1';
const now = sql<string>`UTC_TIMESTAMP()`;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

console.log('Stand-in generator waiting for runs. It produces no timetable.');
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
    await db.updateTable('generation_run')
      .set({
        status: fail ? 'failed' : 'done', finished_at: now,
        message: fail ? 'Stand-in generator: failed on purpose.' : 'Stand-in generator: no timetable was produced.',
      })
      .where('id', '=', run.id).where('status', '=', 'running').execute();
  }
  console.log(`Run ${run.id} ${stopped ? 'was cancelled' : 'ended'}`);
}
