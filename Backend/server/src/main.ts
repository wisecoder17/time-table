import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';

const config = loadConfig();
const app = buildApp(createDb(config.db), config);
await app.listen({ host: config.host, port: config.port });
console.log(`API listening on http://${config.host}:${config.port}`);
