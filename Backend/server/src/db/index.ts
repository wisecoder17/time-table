import { Kysely, MysqlDialect } from 'kysely';
import { createPool } from 'mysql2';
import type { Config } from '../config.js';
import type { Database } from './types.js';

export type Db = Kysely<Database>;

export function createDb(config: Config['db']): Db {
  const pool = createPool({ ...config, dateStrings: true, charset: 'utf8mb4_general_ci', connectionLimit: 10 });
  // The stored data relies on over-long or out-of-range values being refused.
  pool.on('connection', (connection) => {
    connection.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',STRICT_TRANS_TABLES')");
  });
  return new Kysely<Database>({ dialect: new MysqlDialect({ pool }) });
}
