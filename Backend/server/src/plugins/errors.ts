import type { FastifyError, FastifyInstance, FastifyRequest, HTTPMethods } from 'fastify';
import { audit } from '../db/audit.js';
import { nowLocal } from '../db/dates.js';
import type { Db } from '../db/index.js';
import { getActor } from './actor.js';

export class ApiError extends Error {
  constructor(readonly status: number, readonly errorCode: string, message: string) {
    super(message);
  }
}

export const denied = () =>
  new ApiError(403, 'ACCESS_DENIED', 'You do not have permission to access/modify data in this scope.');

const body = (request: FastifyRequest, errorCode: string, message: string) => ({
  errorCode,
  message,
  details: null,
  timestamp: nowLocal(),
  path: request.url.split('?')[0],
});

const CLIENT_ERRORS: Record<number, [string, string]> = {
  400: ['BAD_REQUEST', 'The request could not be read.'],
  404: ['NOT_FOUND', 'Not found.'],
  405: ['METHOD_NOT_ALLOWED', 'Method not allowed.'],
  413: ['PAYLOAD_TOO_LARGE', 'The request is too large.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Content type not supported.'],
};

const METHODS: HTTPMethods[] = ['GET', 'POST', 'PUT', 'DELETE'];

/** What the database refused, in words safe to show. Anything else is a server fault. */
const DATABASE_ERRORS: Record<number, [number, string, string]> = {
  1048: [400, 'BAD_REQUEST', 'A required field is missing.'],
  1364: [400, 'BAD_REQUEST', 'A required field is missing.'],
  1264: [400, 'BAD_REQUEST', 'A value is too long or out of range.'],
  1366: [400, 'BAD_REQUEST', 'A value is too long or out of range.'],
  1406: [400, 'BAD_REQUEST', 'A value is too long or out of range.'],
  1452: [400, 'BAD_REQUEST', 'A referenced record does not exist.'],
  1062: [409, 'CONFLICT', 'A record with that value already exists.'],
  1451: [409, 'CONFLICT', 'This record is still in use.'],
};

function answer(error: FastifyError | ApiError): [number, string, string] | null {
  if (error instanceof ApiError) return [error.status, error.errorCode, error.message];
  const database = DATABASE_ERRORS[(error as { errno?: number }).errno ?? 0];
  if (database) return database;
  const known = error.statusCode === undefined ? undefined : CLIENT_ERRORS[error.statusCode];
  return known ? [error.statusCode!, ...known] : null;
}

/** Error replies never carry internal text; the detail goes to the server log. */
export function registerErrors(app: FastifyInstance, db: Db) {
  app.setErrorHandler(async (error: FastifyError | ApiError, request, reply) => {
    const [status, errorCode, message] = answer(error) ?? [500, 'INTERNAL_ERROR', 'Something went wrong on the server.'];
    if (status === 500) request.log.error(error);

    const route = request.routeOptions.url;
    if (request.method !== 'GET' && route && route !== '/users/login') {
      // Best effort: the refusal must reach the caller even if it cannot be logged.
      try {
        await audit(db, request, await getActor(db, request), {
          action: 'request', type: `${request.method} ${route}`, id: (request.params as { id?: string })?.id ?? (request.params as { '*'?: string })?.['*'],
          outcome: status === 403 ? 'denied' : 'failed', reason: message,
        });
      } catch (failure) {
        request.log.error(failure);
      }
    }
    return reply.code(status).send(body(request, errorCode, message));
  });

  app.setNotFoundHandler((request, reply) => {
    const url = request.url.split('?')[0]!;
    const status = METHODS.some((method) => app.findRoute({ method, url })) ? 405 : 404;
    return reply.code(status).send(body(request, ...CLIENT_ERRORS[status]!));
  });
}
