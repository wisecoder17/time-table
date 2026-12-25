import type { FastifyInstance } from 'fastify';

/** One allowed origin. Any other cross-origin request is refused. */
export function registerCors(app: FastifyInstance, allowed: string) {
  app.addHook('onRequest', async (request, reply) => {
    const { origin, host } = request.headers;
    if (origin === undefined || origin === `http://${host}`) return;
    if (origin !== allowed) {
      // Written directly: the refusal carries no content type.
      reply.hijack();
      reply.raw.writeHead(403).end('Invalid CORS request');
      return reply;
    }
    reply.header('access-control-allow-origin', origin).header('vary', 'Origin');
    reply.header('access-control-allow-credentials', 'true');

    const wanted = request.headers['access-control-request-method'];
    if (request.method !== 'OPTIONS' || wanted === undefined) return;
    const headers = request.headers['access-control-request-headers'];
    reply.header('access-control-allow-methods', wanted).header('access-control-max-age', '1800');
    if (typeof headers === 'string') {
      reply.header('access-control-allow-headers', headers.split(',').map((name) => name.trim()).join(', '));
    }
    return reply.code(200).send();
  });
}
