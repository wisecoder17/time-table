// The defaults are a XAMPP install on this computer, using the examtt4 database.
// Set the variables to use anything else; a deployed server sets all of them.
export function loadConfig() {
  return {
    host: process.env.HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 8080),
    frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000',
    db: {
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? 3306),
      user: process.env.DB_USER ?? 'root',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME ?? 'examtt4',
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;
