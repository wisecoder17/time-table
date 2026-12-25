// Changes to one row, each recorded in the audit log in the same transaction.
import type { FastifyRequest } from 'fastify';
import type { Kysely } from 'kysely';
import type { Actor } from '../plugins/actor.js';
import { audit } from './audit.js';

export type Key = string | number;
export interface Change {
  request: FastifyRequest;
  actor: Actor | null;
  table: string;
  key: string;
}

const find = (db: Kysely<any>, { table, key }: Change, id: Key) =>
  db.selectFrom(table).selectAll().where(key, '=', id).executeTakeFirst();

/** Joins the caller's transaction when there is one. */
const together = <T>(db: Kysely<any>, work: (trx: Kysely<any>) => Promise<T>) =>
  db.isTransaction ? work(db) : db.transaction().execute(work);

/** `id` is given for tables whose key the caller chooses (course code, matric number). */
export async function insertRow(db: Kysely<any>, change: Change, values: Record<string, unknown>, id?: Key) {
  return together(db, async (trx) => {
    const result = await trx.insertInto(change.table).values(values).executeTakeFirstOrThrow();
    const newId = id ?? Number(result.insertId);
    await audit(trx, change.request, change.actor, {
      action: 'create', type: change.table, id: newId, after: await find(trx, change, newId),
    });
    return newId;
  });
}

export async function updateRow(db: Kysely<any>, change: Change, id: Key, values: Record<string, unknown>) {
  if (Object.keys(values).length === 0) return;
  await together(db, async (trx) => {
    const before = await find(trx, change, id);
    await trx.updateTable(change.table).set(values).where(change.key, '=', id).execute();
    await audit(trx, change.request, change.actor, {
      action: 'update', type: change.table, id, before, after: await find(trx, change, id),
    });
  });
}

export async function deleteRow(db: Kysely<any>, change: Change, id: Key) {
  await db.transaction().execute(async (trx) => {
    const before = await find(trx, change, id);
    await trx.deleteFrom(change.table).where(change.key, '=', id).execute();
    await audit(trx, change.request, change.actor, { action: 'delete', type: change.table, id, before });
  });
}

/** Drops the fields a request did not give, for updates that leave those alone. */
export const given = (values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined && value !== null));

/** Current time as stored in columns the API fills itself (UTC). */
export const utcNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
