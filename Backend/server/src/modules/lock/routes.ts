// The exam officer closes college reps' editing once the data is collected.
// What the lock refuses is decided in permissions.ts.
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';
import { insertRow, utcNow } from '../../db/write.js';
import { object, unreadable } from '../../plugins/body.js';
import { allow } from '../../plugins/permissions.js';

export const lockState = async (db: Db) => {
  const latest = await db.selectFrom('data_lock').selectAll().orderBy('id', 'desc').limit(1).executeTakeFirst();
  return { locked: latest?.locked === 1, changedBy: latest?.changed_name ?? null, changedAt: latest?.changed_at ?? null };
};

export function lockRoutes(app: FastifyInstance, db: Db) {
  app.get('/data-lock', allow('signed-in'), async () => lockState(db));

  app.post('/data-lock', allow('cycle.write'), async (request) => {
    const { locked } = object(request.body);
    if (typeof locked !== 'boolean') throw unreadable();
    await insertRow(db, { request, actor: request.actor, table: 'data_lock', key: 'id' }, {
      locked: locked ? 1 : 0, changed_name: request.actor!.username, changed_at: utcNow(),
    });
    return lockState(db);
  });
}
