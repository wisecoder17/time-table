// Slows password guessing: after too many failures a name is refused for a while.
import { ApiError } from '../plugins/errors.js';

const LIMIT = 10;
const WINDOW = 15 * 60 * 1000;

export function loginThrottle(now: () => number = Date.now) {
  const failures = new Map<string, { count: number; until: number }>();
  const current = (key: string) => {
    const entry = failures.get(key);
    if (entry && entry.until <= now()) failures.delete(key);
    return failures.get(key);
  };
  return {
    check(key: string) {
      if ((current(key)?.count ?? 0) >= LIMIT) {
        throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed sign-ins. Try again in 15 minutes.');
      }
    },
    failed(key: string) {
      const entry = current(key);
      failures.set(key, { count: (entry?.count ?? 0) + 1, until: entry?.until ?? now() + WINDOW });
    },
    succeeded(key: string) {
      failures.delete(key);
    },
  };
}
