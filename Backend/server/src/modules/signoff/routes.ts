// College sign-off: a rep confirms the college's data for the current session and
// semester; the exam officer sees who has, and can ask a college to do it again.
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';
import { deleteRow, insertRow, utcNow } from '../../db/write.js';
import { repCollege, universityWide } from '../../plugins/access.js';
import type { Actor } from '../../plugins/actor.js';
import { pathId } from '../../plugins/body.js';
import { ApiError, denied } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';

/** The session and semester being prepared: those of the newest settings. */
async function currentTerm(db: Db) {
  const row = await db.selectFrom('general_settings').select(['session', 'semester'])
    .orderBy('id', 'desc').limit(1).executeTakeFirst();
  return row?.session && row.semester !== null ? { session: row.session, semester: row.semester } : null;
}

/** Every college with its confirmation for one term, if it has given one. */
export async function signoffs(db: Db, term: { session: string; semester: number }) {
  const colleges = await db.selectFrom('centre').select(['id', 'Code as code', 'name']).orderBy('Code').execute();
  const signed = await db.selectFrom('college_signoff').selectAll()
    .where('session', '=', term.session).where('semester', '=', term.semester).execute();
  return colleges.map((college) => {
    const row = signed.find((one) => one.college_id === college.id);
    return { ...college, signedBy: row?.signed_name ?? null, signedAt: row?.signed_at ?? null };
  });
}

/** A rep is shown their own college; the officer and administrator all of them. */
async function view(db: Db, actor: Actor | null) {
  const term = await currentTerm(db);
  if (!term) return { session: null, semester: null, colleges: [] };
  const all = await signoffs(db, term);
  return { ...term, colleges: universityWide(actor) ? all : all.filter((college) => college.id === repCollege(actor)) };
}

export function signoffRoutes(app: FastifyInstance, db: Db) {
  app.get('/signoffs', allow('signoff.read'), async (request) => view(db, request.actor));

  app.post('/signoffs', allow('signoff.write'), async (request) => {
    const college = repCollege(request.actor);
    if (college === null) throw denied();
    const term = await currentTerm(db);
    if (!term) throw new ApiError(409, 'CONFLICT', 'The exam officer has not set the session and semester yet.');
    try {
      await insertRow(db, { request, actor: request.actor, table: 'college_signoff', key: 'id' }, {
        college_id: college, ...term, signed_name: request.actor!.username, signed_at: utcNow(),
      });
    } catch (error) {
      if ((error as { errno?: number }).errno !== 1062) throw error;
      throw new ApiError(409, 'CONFLICT', 'Your college has already confirmed its data.');
    }
    return view(db, request.actor);
  });

  app.delete<{ Params: { collegeId: string } }>('/signoffs/:collegeId', allow('cycle.write'), async (request) => {
    const college = pathId(request.params.collegeId);
    const term = await currentTerm(db);
    const row = term && await db.selectFrom('college_signoff').select('id').where('college_id', '=', college)
      .where('session', '=', term.session).where('semester', '=', term.semester).executeTakeFirst();
    // Nothing to reset is not a failure.
    if (row) await deleteRow(db, { request, actor: request.actor, table: 'college_signoff', key: 'id' }, row.id);
    return view(db, request.actor);
  });
}
