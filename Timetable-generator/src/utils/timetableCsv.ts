export interface Period {
  period: number;
  date: string;
  week: number;
  periodOfDay: number;
  outsideDates: boolean;
}

export interface Entry {
  period: number;
  course: string;
  title: string | null;
  venue: string;
  venueName: string | null;
  students: number | null;
}

/** Quoted, and never read by a spreadsheet as a formula. */
const cell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

export const timetableCsv = (periods: Period[], entries: Entry[]) => {
  const byNumber = new Map(periods.map((p) => [p.period, p]));
  const rows = entries.map((e) => [
    byNumber.get(e.period)?.date, byNumber.get(e.period)?.periodOfDay,
    e.course, e.title, e.venue, e.venueName, e.students,
  ]);
  return [["Date", "Period of day", "Course code", "Course title", "Venue code", "Venue", "Students"], ...rows]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
};
