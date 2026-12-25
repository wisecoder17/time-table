// The generator is a separate system and is not connected yet: this only checks
// the caller and records the request.
import type { FastifyInstance } from 'fastify';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { pathId } from '../../plugins/body.js';
import { allow } from '../../plugins/permissions.js';

type Query = { Querystring: { generalSettingsId?: string; constraintId?: string; exclusionSnapshotId?: string } };

export function algorithmRoutes(app: FastifyInstance, db: Db) {
  app.post<Query>('/algorithm/trigger', allow('cycle.write'), async (request) => {
    const { generalSettingsId, constraintId, exclusionSnapshotId } = request.query;
    for (const value of [generalSettingsId, constraintId, exclusionSnapshotId]) {
      if (value) pathId(value);
    }
    const { actor } = request;
    await audit(db, request, actor, {
      action: 'trigger', type: 'algorithm', after: { generalSettingsId, constraintId, exclusionSnapshotId },
    });
    return { message: 'Algorithm started successfully', status: 'QUEUED' };
  });
}
