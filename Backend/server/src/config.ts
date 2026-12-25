// The database has no default on purpose: the server must be told which one to use.
function required(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function loadConfig() {
  return {
    host: process.env.HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 8080),
    frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000',
    db: {
      host: required('DB_HOST'),
      port: Number(required('DB_PORT')),
      user: required('DB_USER'),
      password: process.env.DB_PASSWORD ?? '',
      database: required('DB_NAME'),
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;
