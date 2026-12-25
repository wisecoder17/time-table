// Suggested changes and reported problems. Someone who cannot edit a venue or
// course asks; an exam officer or administrator decides. Accepting a change
// applies it; a report is only ever resolved with a note.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { audit } from '../../db/audit.js';
import type { Db } from '../../db/index.js';
import { insertRow, updateRow, utcNow } from '../../db/write.js';
import { repCollege, universityWide } from '../../plugins/access.js';
import { integer, object, pathId, text, unreadable, type Body } from '../../plugins/body.js';
import { ApiError, denied } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { check } from '../../plugins/rules.js';

type ById = { Params: { id: string } };
type Kind = 'venue' | 'course';
type Values = Record<string, string | number | null>;

/** The fields that can be asked for: name in the request, column, whether it is a number. */
const FIELDS: Record<Kind, Record<string, [string, 'text' | 'number']>> = {
  course: {
    code: ['code', 'text'], title: ['title', 'text'], unit: ['unit', 'number'], semester: ['semester', 'number'],
    enrollmentCount: ['enCount', 'number'],
  },
  venue: {
    venueCode: ['vCode', 'text'], name: ['Name', 'text'], capacity: ['Capacity', 'number'],
    actualCapacity: ['actualcap', 'number'], type: ['Type', 'number'], preference: ['Preference', 'number'],
    inUse: ['InUse', 'number'],
  },
};
const KEY: Record<Kind, string> = { course: 'code', venue: 'ID' };
const NEEDED: Record<Kind, string[]> = { course: ['code', 'title'], venue: ['venueCode', 'name', 'capacity'] };

/** What may be reported, and the fewest records each needs. */
const CATEGORIES: Record<string, { least: number; kinds: Kind[] }> = {
  wrong_code: { least: 1, kinds: ['course', 'venue'] },
  clash: { least: 2, kinds: ['course'] },
  slashed: { least: 2, kinds: ['course'] },
  duplicate: { least: 1, kinds: ['course', 'venue'] },
  other: { least: 0, kinds: ['course', 'venue'] },
};

const invalid = (message: string) => new ApiError(400, 'INVALID_ARGUMENT', message);
const conflict = (message: string) => new ApiError(409, 'CONFLICT', message);

const words = (body: Body, field: string, most: number) => {
  const value = text(body, field)?.trim() ?? '';
  if (value.length > most) throw invalid(`The ${field} must be at most ${most} characters.`);
  return value;
};

/** How long the stored columns are, where they are short. */
const WIDTH: Record<string, number> = { code: 15, title: 40, vCode: 13, Name: 40 };

/** The given fields, by column name. */
const columns = (kind: Kind, input: unknown): Values => {
  const body = object(input);
  const values: Values = {};
  for (const [field, [column, type]] of Object.entries(FIELDS[kind])) {
    const value = type === 'number' ? integer(body, field) : words(body, field, WIDTH[column] ?? 40);
    if (body[field] !== undefined && value !== null && value !== '') values[column] = value!;
  }
  check(kind, values);
  return values;
};

const named = (kind: Kind, values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(FIELDS[kind])
    .filter(([, [column]]) => values[column] !== undefined)
    .map(([field, [column]]) => [field, values[column]]));

export function requestRoutes(app: FastifyInstance, db: Db) {
  const record = async (from: Db, kind: Kind, key: string, lock = false) => {
    let query = from.selectFrom(kind as 'course').selectAll().where(KEY[kind] as 'code', '=', key);
    if (lock) query = query.forUpdate();
    return (await query.executeTakeFirst()) as Record<string, any> | undefined;
  };
  const label = (kind: Kind, row: Record<string, any>) =>
    kind === 'course' ? `${row.code} ${row.title ?? ''}`.trim() : `${row.vCode} ${row.Name ?? ''}`.trim();

  /** A record the caller may ask about. Venues belong to a college, and only its rep may. */
  const reachable = async (request: FastifyRequest, kind: Kind, key: string) => {
    const row = await record(db, kind, key);
    if (!row) throw new ApiError(404, 'NOT_FOUND', `That ${kind} no longer exists.`);
    if (kind === 'venue' && row.cenID !== repCollege(request.actor)) throw denied();
    return row;
  };

  const found = async (id: number) => {
    const row = await db.selectFrom('change_request').selectAll().where('id', '=', id).executeTakeFirst();
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'That request does not exist.');
    return row;
  };
  const parsed = (value: string | null) => (value === null ? null : JSON.parse(value));
  const dto = (row: Awaited<ReturnType<typeof found>>) => ({
    id: row.id, type: row.type, category: row.category, kind: row.kind, action: row.action,
    records: parsed(row.records) ?? [],
    before: row.before_value === null ? null : named(row.kind as Kind, parsed(row.before_value)),
    proposed: row.proposed_value === null ? null : named(row.kind as Kind, parsed(row.proposed_value)),
    reason: row.reason, status: row.status, requestedBy: row.requested_name, createdAt: row.created_at,
    decidedBy: row.decided_name, decidedAt: row.decided_at, note: row.decision_note,
    mine: false,
  });

  app.get('/requests', allow('requests.read'), async (request) => {
    const actor = request.actor!;
    let query = db.selectFrom('change_request').selectAll().orderBy('id');
    if (!universityWide(actor)) query = query.where('requested_by', '=', actor.id);
    return (await query.execute()).map((row) => ({ ...dto(row), mine: row.requested_by === actor.id }));
  });

  app.post('/requests', allow('requests.submit'), async (request) => {
    const actor = request.actor!;
    const body = object(request.body);
    const type = text(body, 'type');
    const kind = text(body, 'kind') as Kind;
    if ((type !== 'change' && type !== 'report') || !(kind in FIELDS)) throw unreadable();
    if (kind === 'venue' && repCollege(actor) === null) throw denied();
    const reason = words(body, 'reason', 1000);
    if (!reason) throw invalid('Say why, so it can be decided.');

    const values: Record<string, unknown> = {
      type, kind, reason, status: 'open', requested_by: actor.id, requested_name: actor.username,
      college_id: actor.collegeId, department_id: actor.departmentId, created_at: utcNow(),
    };
    if (type === 'report') {
      const category = text(body, 'category') ?? '';
      const rule = CATEGORIES[category];
      if (!rule || !rule.kinds.includes(kind)) throw unreadable();
      const given = body.records ?? [];
      if (!Array.isArray(given) || given.length > 20) throw unreadable();
      const keys = [...new Set(given.map(String))];
      if (keys.length < rule.least) throw invalid(rule.least > 1 ? `Choose at least ${rule.least} ${kind}s.` : `Choose the ${kind}.`);
      const records = [];
      for (const key of keys) records.push({ key, label: label(kind, await reachable(request, kind, key)) });
      Object.assign(values, { category, records: JSON.stringify(records) });
    } else {
      const action = text(body, 'action');
      if (action !== 'add' && action !== 'change') throw unreadable();
      const proposed = columns(kind, body.proposed);
      if (action === 'add') {
        const absent = NEEDED[kind].filter((field) => proposed[FIELDS[kind][field]![0]] === undefined);
        if (absent.length) throw invalid(`Fill in: ${absent.join(', ')}.`);
        // A new venue goes to the rep's own college, whatever the request says.
        if (kind === 'venue') proposed.cenID = repCollege(actor);
        if (kind === 'course' && (await record(db, kind, String(proposed.code)))) {
          throw conflict(`Course with code ${proposed.code} already exists.`);
        }
        const name = label(kind, proposed);
        Object.assign(values, { action, records: JSON.stringify([{ key: null, label: name }]), proposed_value: JSON.stringify(proposed) });
      } else {
        const key = String(body.recordKey ?? '');
        const current = await reachable(request, kind, key);
        if (kind === 'course') delete proposed.code;
        const touched = Object.keys(proposed).filter((column) => proposed[column] !== current[column]);
        if (!touched.length) throw invalid('Nothing would change.');
        const open = await db.selectFrom('change_request').select('id')
          .where('requested_by', '=', actor.id).where('status', '=', 'open').where('type', '=', 'change')
          .where('kind', '=', kind).where('record_key', '=', key).executeTakeFirst();
        if (open) throw conflict('You already have an open request for this record.');
        Object.assign(values, {
          action, record_key: key, records: JSON.stringify([{ key, label: label(kind, current) }]),
          proposed_value: JSON.stringify(Object.fromEntries(touched.map((column) => [column, proposed[column]]))),
          before_value: JSON.stringify(Object.fromEntries(touched.map((column) => [column, current[column]]))),
        });
      }
    }
    const id = await insertRow(db, { request, actor, table: 'change_request', key: 'id' }, values);
    return { id };
  });

  /** Closes an open request. The row is locked first, so it is decided only once. */
  const decide = async (
    request: FastifyRequest<ById>, status: string,
    { only, apply, needsNote }: {
      only?: 'change' | 'report';
      apply?: (trx: Db, row: Awaited<ReturnType<typeof found>>) => Promise<void>;
      needsNote?: boolean;
    } = {},
  ) => {
    const id = pathId(request.params.id);
    const actor = request.actor!;
    const note = words(object(request.body ?? {}), 'note', 500);
    if (needsNote && !note) throw invalid('Add a note, so the person knows why.');
    await found(id);
    await db.transaction().execute(async (trx) => {
      const row = await trx.selectFrom('change_request').selectAll().where('id', '=', id).forUpdate().executeTakeFirstOrThrow();
      if (status === 'withdrawn' && row.requested_by !== actor.id) throw denied();
      if (row.status !== 'open') throw conflict(`This request was already ${row.status}.`);
      if (only && row.type !== only) throw invalid(only === 'change' ? 'A report is resolved, not accepted.' : 'A change is accepted or declined.');
      await apply?.(trx, row);
      const changes = {
        status, decided_by: actor.id, decided_name: actor.username, decided_at: utcNow(), decision_note: note || null,
      };
      await trx.updateTable('change_request').set(changes).where('id', '=', id).execute();
      await audit(trx, request, actor, { action: 'update', type: 'change_request', id, before: row, after: { ...row, ...changes } });
    });
    return dto(await found(id));
  };

  /** Makes the change that was asked for, unless the record has moved on since. */
  const applyTo = (request: FastifyRequest) => async (trx: Db, row: Awaited<ReturnType<typeof found>>) => {
    const kind = row.kind as Kind;
    const proposed = JSON.parse(row.proposed_value!) as Values;
    check(kind, proposed);
    const context = { request, actor: request.actor, table: kind, key: KEY[kind] };
    if (row.action === 'add') {
      if (kind === 'course') {
        if (await record(trx, kind, String(proposed.code), true)) throw conflict(`Course with code ${proposed.code} already exists.`);
        await insertRow(trx, context, proposed, String(proposed.code));
      } else {
        await insertRow(trx, context, { Type: 1, Preference: 1, InUse: 1, ...proposed });
      }
      return;
    }
    const current = await record(trx, kind, row.record_key!, true);
    if (!current) throw conflict(`That ${kind} no longer exists. Decline the request.`);
    const before = JSON.parse(row.before_value!) as Values;
    const moved = Object.keys(before).filter((column) => current[column] !== before[column]);
    if (moved.length) {
      const fields = Object.keys(named(kind, Object.fromEntries(moved.map((column) => [column, true]))));
      throw conflict(`The record has changed since this was asked (${fields.join(', ')}). Edit it by hand, or decline.`);
    }
    await updateRow(trx, context, kind === 'venue' ? Number(row.record_key) : row.record_key!, proposed);
  };

  app.post<ById>('/requests/:id/accept', allow('requests.decide'), async (request) =>
    decide(request, 'accepted', { only: 'change', apply: applyTo(request) }));
  app.post<ById>('/requests/:id/resolve', allow('requests.decide'), async (request) =>
    decide(request, 'resolved', { only: 'report', needsNote: true }));
  app.post<ById>('/requests/:id/decline', allow('requests.decide'), async (request) =>
    decide(request, 'declined', { needsNote: true }));
  app.post<ById>('/requests/:id/withdraw', allow('requests.submit'), async (request) =>
    decide(request, 'withdrawn'));
}
