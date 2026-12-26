// Reading the audit log. Nothing here writes to it or removes from it.
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import type { Db } from '../../db/index.js';
import { unreadable } from '../../plugins/body.js';
import { allow } from '../../plugins/permissions.js';

/** What an exam officer who is not an administrator sees: the timetable setup. */
const CYCLE_RECORDS = [
  'algorithm', 'college_signoff', 'constraint_table', 'data_lock', 'examtab', 'general_settings', 'generation_run', 'optimization_settings',
  'output_tab', 'period_exclusion_snapshots',
];
/** Refused or failed attempts are recorded under the route tried. */
const CYCLE_ATTEMPTS = [
  'POST /algorithm/trigger', 'POST /constraint/add', 'POST /data-lock', 'POST /api/periods/exclusions',
  'PUT /api/periods/exclusions/:id/activate', 'POST /settings/general', 'POST /output/save', 'POST /examtab/post',
  'POST /optimization/save', 'POST /runs/:id/cancel', 'POST /signoffs', 'DELETE /signoffs/:collegeId',
];

const PAGE = 50;

const parsed = (json: string | null): unknown => {
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return json;
  }
};

export function auditRoutes(app: FastifyInstance, db: Db) {
  app.get<{ Querystring: Record<string, unknown> }>('/audit', allow('audit.read'), async (request) => {
    const given = (name: string) => {
      const value = request.query[name];
      if (value === undefined || value === '') return undefined;
      if (typeof value !== 'string' || value.length > 100) throw unreadable();
      return value;
    };
    const type = given('type');
    const person = given('person');
    const outcome = given('outcome');
    const before = given('before');
    if (before !== undefined && !/^\d{1,15}$/.test(before)) throw unreadable();

    const everything = request.actor!.roles.includes('AD');
    let visible = db.selectFrom('audit_event');
    if (!everything) visible = visible.where('record_type', 'in', [...CYCLE_RECORDS, ...CYCLE_ATTEMPTS]);

    let query = visible
      .select([
        'id', 'actor_username', 'action', 'record_type', 'record_id',
        'before_value', 'after_value', 'reason', 'outcome',
      ])
      // Seconds since 1970, so the server's time zone does not matter.
      .select(sql<number>`UNIX_TIMESTAMP(at)`.as('seconds'))
      .orderBy('id', 'desc')
      .limit(PAGE + 1);
    if (type) query = query.where('record_type', '=', type);
    if (person) query = query.where('actor_username', '=', person);
    if (outcome) query = query.where('outcome', '=', outcome);
    if (before) query = query.where('id', '<', Number(before));

    const rows = await query.execute();
    const types = await visible.select('record_type').distinct().where('action', '!=', 'request').orderBy('record_type').execute();
    return {
      events: rows.slice(0, PAGE).map((row) => ({
        id: Number(row.id), at: new Date(Number(row.seconds) * 1000).toISOString(),
        by: row.actor_username, action: row.action, type: row.record_type,
        key: row.record_id, before: parsed(row.before_value), after: parsed(row.after_value),
        reason: row.reason, outcome: row.outcome,
      })),
      more: rows.length > PAGE,
      types: types.map((row) => row.record_type),
    };
  });
}
