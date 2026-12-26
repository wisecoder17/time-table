import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { apiClient } from "../services/api/apiClient";
import { Entry, Period, timetableCsv } from "../utils/timetableCsv";

interface Result {
  run: { id: number; status: string; message: string | null };
  periods: Period[];
  entries: Entry[];
}

const day = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** What one run produced, read only. */
const TimetableResultPage: React.FC = () => {
  const { id } = useParams();
  const [result, setResult] = useState<Result | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    apiClient
      .get<Result>(`/runs/${id}/timetable`)
      .then(setResult)
      .catch((error: any) => toast.error(error.message || "Could not load the timetable."));
  }, [id]);

  if (!result) return <p role="status" className="pt-8 text-sm text-institutional-muted">Loading…</p>;
  const { run, periods, entries } = result;

  const wanted = search.trim().toLowerCase();
  const shown = wanted
    ? entries.filter((e) => [e.course, e.title, e.venue, e.venueName].some((v) => v?.toLowerCase().includes(wanted)))
    : entries;
  const used = new Set(entries.map((e) => e.period));
  const weeks = Array.from(new Set(periods.map((p) => p.week)));
  const slots = Array.from(new Set(periods.map((p) => p.periodOfDay)));
  const known = new Set(periods.map((p) => p.period));
  const stray = entries.filter((e) => !known.has(e.period)).length;

  const download = () => {
    // The leading mark tells Excel the file is UTF-8.
    const url = URL.createObjectURL(new Blob(["﻿" + timetableCsv(periods, entries)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `timetable-run-${run.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pt-8 pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/timetable" className="text-xs font-bold text-brick underline">Back to runs</Link>
          <h1 className="text-3xl font-black text-institutional-primary tracking-tight">Timetable, run {run.id}</h1>
        </div>
        {entries.length > 0 && (
          <button type="button" onClick={download}
            className="px-4 py-2 rounded-institutional border border-brick/20 text-brick text-xs font-black uppercase tracking-widest">
            Download CSV
          </button>
        )}
      </div>

      {run.message && (
        <p role="note" className="rounded-institutional border border-gold bg-gold/20 p-3 text-sm font-bold text-institutional-primary">
          {run.message}
        </p>
      )}
      {entries.length === 0 && (
        <p className="text-sm text-institutional-muted">
          {run.status === "done" ? "This run produced no timetable." : "This run has not finished, so there is no timetable."}
        </p>
      )}
      {stray > 0 && (
        <p className="text-sm text-status-error">
          {stray} entries fall outside the exam calendar and are only in the download.
        </p>
      )}

      {entries.length > 0 && (
        <>
          <input aria-label="Find a course or venue" placeholder="Find a course or venue" value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-2 rounded-institutional border border-brick/10 bg-surface text-sm w-full max-w-sm" />
          {weeks.map((week) => {
            // Only days with exam dates or entries, so empty weekends take no room.
            const dates = Array.from(new Set(
              periods.filter((p) => p.week === week && (!p.outsideDates || used.has(p.period))).map((p) => p.date),
            ));
            if (!dates.length) return null;
            return (
              <div key={week} className="overflow-x-auto">
                <table aria-label={`Week ${week}`} className="min-w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="border border-brick/10 p-2 text-left text-xs uppercase">Week {week}</th>
                      {dates.map((date) => (
                        <th key={date} scope="col" className="border border-brick/10 p-2 text-left min-w-[10rem]">{day(date)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {slots.map((slot) => (
                      <tr key={slot} className="align-top">
                        <th scope="row" className="border border-brick/10 p-2 text-left text-xs">Period {slot}</th>
                        {dates.map((date) => {
                          const period = periods.find((p) => p.date === date && p.periodOfDay === slot)?.period;
                          return (
                            <td key={date} className="border border-brick/10 bg-surface p-2">
                              {shown.filter((e) => e.period === period).map((e) => (
                                <div key={`${e.course}-${e.venue}`} className="mb-1">
                                  <span className="font-bold" title={e.title ?? undefined}>{e.course}</span>{" "}
                                  <span className="text-institutional-muted" title={e.venueName ?? undefined}>{e.venue}</span>
                                </div>
                              ))}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
};

export default TimetableResultPage;
