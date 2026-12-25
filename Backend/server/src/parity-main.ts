// Test entry point only. The comparison suite names the caller with a header
// instead of signing in, so this refuses to run against anything but a local
// throwaway database.
import { sessionIdentity, type Authenticate } from './auth/session.js';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';

const config = loadConfig();
if (config.db.host !== '127.0.0.1' || !config.db.database.includes('parity') || config.host !== '127.0.0.1') {
  throw new Error('Refusing: the header sign-in only runs on 127.0.0.1 against a parity database.');
}

const headerIdentity: Authenticate = async (db, request) => {
  const username = request.headers['x-actor-username'];
  return typeof username === 'string' ? { username, verified: false } : sessionIdentity(db, request);
};

const app = buildApp(createDb(config.db), config, headerIdentity);
await app.listen({ host: config.host, port: config.port });
console.log(`Parity API listening on http://${config.host}:${config.port}`);
