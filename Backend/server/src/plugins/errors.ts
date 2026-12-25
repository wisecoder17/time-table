import type { FastifyError, FastifyInstance, FastifyRequest, HTTPMethods } from 'fastify';
import { nowLocal } from '../db/dates.js';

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

/** Error replies never carry internal text; the detail goes to the server log. */
export function registerErrors(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError | ApiError, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.status).send(body(request, error.errorCode, error.message));
    }
    const known = error.statusCode === undefined ? undefined : CLIENT_ERRORS[error.statusCode];
    if (known) return reply.code(error.statusCode!).send(body(request, ...known));
    request.log.error(error);
    return reply.code(500).send(body(request, 'INTERNAL_ERROR', 'Something went wrong on the server.'));
  });

  app.setNotFoundHandler((request, reply) => {
    const url = request.url.split('?')[0]!;
    const status = METHODS.some((method) => app.findRoute({ method, url })) ? 405 : 404;
    return reply.code(status).send(body(request, ...CLIENT_ERRORS[status]!));
  });
}
