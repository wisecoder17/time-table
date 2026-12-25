// The generator is a separate system and is not connected yet: this only checks
// the caller and records the request.
import type { FastifyInstance } from 'fastify';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { requireAdmin } from '../../plugins/access.js';
import { getActor } from '../../plugins/actor.js';
import { pathId } from '../../plugins/body.js';

type Query = { Querystring: { generalSettingsId?: string; constraintId?: string; exclusionSnapshotId?: string } };

export function algorithmRoutes(app: FastifyInstance, db: Db) {
  app.post<Query>('/algorithm/trigger', async (request) => {
    const { generalSettingsId, constraintId, exclusionSnapshotId } = request.query;
    for (const value of [generalSettingsId, constraintId, exclusionSnapshotId]) {
      if (value) pathId(value);
    }
    const actor = await getActor(db, request);
    requireAdmin(actor);
    await audit(db, request, actor, {
      action: 'trigger', type: 'algorithm', after: { generalSettingsId, constraintId, exclusionSnapshotId },
    });
    return { message: 'Algorithm started successfully', status: 'QUEUED' };
  });
}
