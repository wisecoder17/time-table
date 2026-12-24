// Only values that differ between two identical runs are replaced, and the
// replacement keeps their shape, so a change of format still shows.
const DATE_TIME = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?/g;
const RECENT_MS = 36 * 3600 * 1000;

function replaceDateTime(match, fraction, zone, now) {
  const parsed = Date.parse(match.replace(' ', 'T').replace(fraction ?? '', '') + (zone ? '' : 'Z'));
  if (!Number.isFinite(parsed) || Math.abs(parsed - now) > RECENT_MS) return match;
  const shape = match.replace(fraction ?? '', fraction ? '.f' : '').replace(/\d/g, '9');
  // Hours between the written clock time and real time: exposes time zone shifts.
  return `<now ${shape} ${Math.round((parsed - now) / 3600000)}h>`;
}

export function normalise(value, now = Date.now()) {
  if (Array.isArray(value)) return value.map((item) => normalise(item, now));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalise(item, now)]));
  }
  if (typeof value !== 'string') return value;
  const bcrypt = /^\$(2[aby])\$(\d\d)\$[./A-Za-z0-9]{53}$/.exec(value);
  if (bcrypt) return `<bcrypt ${bcrypt[1]} ${bcrypt[2]}>`;
  const today = new Date(now);
  const javaDay = today.toDateString().slice(0, 10); // e.g. "Thu Dec 24"
  return value
    .replace(DATE_TIME, (match, fraction, zone) => replaceDateTime(match, fraction, zone, now))
    .replace(new RegExp(`${javaDay} \\d\\d:\\d\\d:\\d\\d \\w+ \\d{4}`, 'g'), '<java-date today>')
    .replace(/(\b[\w.]+)@[0-9a-f]{6,}\b/g, '$1@<hash>');
}
