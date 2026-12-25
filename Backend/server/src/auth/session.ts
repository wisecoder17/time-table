// Server-side sessions. The browser holds a random token in an HttpOnly cookie;
// the database holds only its hash, so a copy of the table signs nobody in.
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import type { Db } from '../db/index.js';

const COOKIE = 'sid';
/** A sign-in ends after this long however busy, or sooner if nothing is asked of the server. */
const HOURS = 8;
const IDLE_MINUTES = 60;

export interface Identity {
  userId?: number;
  username?: string;
  /** True only when the caller proved who they are by signing in. */
  verified: boolean;
  /** The value a signed-in browser must send back on anything that changes data. */
  csrfToken?: string;
}

export type Authenticate = (db: Db, request: FastifyRequest) => Promise<Identity | null>;

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

function token(request: FastifyRequest): string | null {
  for (const part of request.headers.cookie?.split(';') ?? []) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE && value) return value;
  }
  return null;
}

export const sessionIdentity: Authenticate = async (db, request) => {
  const sent = token(request);
  if (!sent) return null;
  const session = await db
    .selectFrom('user_session').select('user_id')
    .where('token_hash', '=', hash(sent)).where('expires_at', '>', sql<string>`NOW()`)
    .where('last_seen_at', '>', sql<string>`NOW() - INTERVAL ${sql.lit(IDLE_MINUTES)} MINUTE`)
    .executeTakeFirst();
  if (session) {
    // At most one write a minute for each sign-in.
    await db.updateTable('user_session').set({ last_seen_at: sql<string>`NOW()` })
      .where('token_hash', '=', hash(sent)).where('last_seen_at', '<', sql<string>`NOW() - INTERVAL 1 MINUTE`)
      .execute();
  }
  return session ? { userId: session.user_id, verified: true, csrfToken: hash(`csrf:${sent}`) } : null;
};

const cookie = (value: string, seconds: number, secure: boolean) =>
  `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${seconds}${secure ? '; Secure' : ''}`;

export async function startSession(db: Db, reply: FastifyReply, userId: number, secure: boolean) {
  const value = randomBytes(32).toString('base64url');
  await db.deleteFrom('user_session').where('expires_at', '<=', sql<string>`NOW()`).execute();
  await db
    .insertInto('user_session')
    .values({ token_hash: hash(value), user_id: userId, expires_at: sql<string>`NOW() + INTERVAL ${sql.lit(HOURS)} HOUR` })
    .execute();
  reply.header('set-cookie', cookie(value, HOURS * 3600, secure));
}

/** Signs the account out everywhere; `keep` spares the browser making the request. */
export async function endSessionsOf(db: Db, userId: number, keep?: FastifyRequest) {
  let query = db.deleteFrom('user_session').where('user_id', '=', userId);
  const sent = keep && token(keep);
  if (sent) query = query.where('token_hash', '!=', hash(sent));
  await query.execute();
}

export async function endSession(db: Db, request: FastifyRequest, reply: FastifyReply, secure: boolean) {
  const sent = token(request);
  if (sent) await db.deleteFrom('user_session').where('token_hash', '=', hash(sent)).execute();
  reply.header('set-cookie', cookie('', 0, secure));
}
