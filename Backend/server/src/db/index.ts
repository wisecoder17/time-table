import { Kysely, MysqlDialect } from 'kysely';
import { createPool } from 'mysql2';
import type { Config } from '../config.js';
import type { Database } from './types.js';

export type Db = Kysely<Database>;

export function createDb(config: Config['db']): Db {
  const pool = createPool({ ...config, dateStrings: true, charset: 'utf8mb4_general_ci', connectionLimit: 10 });
  return new Kysely<Database>({ dialect: new MysqlDialect({ pool }) });
}
