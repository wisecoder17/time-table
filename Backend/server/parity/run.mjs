// Usage: npm run record | npm run replay [-- -t "name filter"]   (no filter when recording)
//
// PARITY_BASE_URL   API under test (default http://127.0.0.1:8080)
// PARITY_DB_HOST    must be 127.0.0.1
// PARITY_DB_PORT    scratch server, never 3306 (default 3307)
// PARITY_DB_NAME    must contain "parity" (default examtt3_parity); dropped and rebuilt
//
// Start the API against that database first, with the same time zone as the
// recording (see recordings/meta.json). Recording also needs PARITY_JAVA_DB=1
// to confirm the API under test is the Java one.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [mode, ...rest] = process.argv.slice(2);
if (!['record', 'replay'].includes(mode)) {
  console.error('Usage: node run.mjs record|replay');
  process.exit(2);
}
if (mode === 'record') {
  if (rest.length) {
    // A filtered run would rewrite a group file with only the matching cases.
    console.error('Record runs every case; filters are only allowed for replay.');
    process.exit(2);
  }
  if (!process.env.PARITY_JAVA_DB) {
    console.error('Recording overwrites the baseline. Set PARITY_JAVA_DB=1 if the API under test is the Java one.');
    process.exit(2);
  }
  mkdirSync(new URL('./recordings/', import.meta.url), { recursive: true });
  const meta = { recordedAt: new Date().toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  writeFileSync(new URL('./recordings/meta.json', import.meta.url), `${JSON.stringify(meta, null, 1)}\n`);
}
const vitest = fileURLToPath(new URL('./node_modules/vitest/vitest.mjs', import.meta.url));
const result = spawnSync(process.execPath, [vitest, 'run', ...rest], {
  cwd: fileURLToPath(new URL('.', import.meta.url)),
  env: { ...process.env, PARITY_MODE: mode },
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
