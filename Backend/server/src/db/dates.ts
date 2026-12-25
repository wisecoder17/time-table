// The three ways the previous API wrote date-times. Clients depend on each.
const pad = (value: number, width = 2) => String(value).padStart(width, '0');

/** TIMESTAMP column: "2020-03-04T05:06:07.000+00:00", clock time unchanged. */
export const offsetDateTime = (value: string | null) =>
  value === null ? null : `${value.replace(' ', 'T').slice(0, 19)}.000+00:00`;

const localParts = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
  `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

/** Exclusion snapshots: the stored value is UTC, shown as local time without a zone. */
export const localDateTime = (value: string | null) =>
  value === null ? null : localParts(new Date(`${value.replace(' ', 'T')}Z`));

/** Error bodies: the current local time with a fraction. */
export const nowLocal = () => {
  const now = new Date();
  return `${localParts(now)}.${pad(now.getMilliseconds(), 3)}`;
};
