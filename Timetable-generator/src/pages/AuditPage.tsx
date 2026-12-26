import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { apiClient } from "../services/api/apiClient";

interface AuditEvent {
  id: number;
  at: string;
  by: string | null;
  action: string;
  type: string;
  key: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  outcome: "allowed" | "denied" | "failed";
}

interface AuditPageData {
  events: AuditEvent[];
  more: boolean;
  types: string[];
}

const NAMES: Record<string, string> = {
  algorithm: "Timetable run",
  centre: "College",
  change_request: "Request",
  constraint_table: "Scheduling rules",
  course: "Course",
  data_lock: "Data lock",
  department: "Department",
  examtab: "Examination settings",
  general_settings: "General settings",
  generation_run: "Timetable run", college_signoff: "College sign-off",
  optimization_settings: "Optimisation settings",
  output_tab: "Output settings",
  period_exclusion_snapshots: "Excluded periods",
  program: "Programme",
  registration: "Course registration",
  sign_in: "Sign-ins",
  staffmc: "Staff",
  student: "Student",
  student_semester_registration: "Semester enrolment",
  user_role: "Account roles",
  users: "Account",
  venue: "Venue",
};

const DONE: Record<string, string> = {
  create: "Added",
  update: "Changed",
  delete: "Deleted",
  activate: "Activated",
  trigger: "Started",
};

const titleOf = (e: AuditEvent) => {
  // A refused or failed attempt is stored under the route that was tried.
  if (e.action === "signout") return "Signed out";
  if (e.action === "signin") return e.outcome === "allowed" ? "Signed in" : "Sign-in failed";
  if (e.action === "request") return `${e.outcome === "denied" ? "Refused" : "Failed"}: ${e.type}`;
  return `${DONE[e.action] ?? e.action} ${NAMES[e.type] ?? e.type}${e.key ? ` ${e.key}` : ""}`;
};

const whoOf = (e: AuditEvent) => {
  // A failed sign-in proves nothing about who tried it: name the account aimed at.
  if (e.action === "signin" && e.outcome !== "allowed") return e.by ? `for ${e.by}` : "for an unknown name";
  return `by ${e.by ?? "someone not signed in"}`;
};

const shown = (value: unknown) =>
  value === null || value === undefined || value === ""
    ? "empty"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

const asRecord = (value: unknown) =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** The fields that differ; for an add or a delete, every field that has a value. */
const changed = (e: AuditEvent) => {
  const before = asRecord(e.before);
  const after = asRecord(e.after);
  return Object.keys({ ...before, ...after })
    .filter((field) => shown(before[field]) !== shown(after[field]))
    .map((field) => ({ field, was: shown(before[field]), now: shown(after[field]) }));
};

const AuditPage: React.FC = () => {
  const [type, setType] = useState("");
  const [outcome, setOutcome] = useState("");
  const [person, setPerson] = useState("");
  const [asked, setAsked] = useState("");
  const [data, setData] = useState<AuditPageData | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchPage = useCallback(
    (before?: number) => {
      const query = new URLSearchParams();
      if (type) query.set("type", type);
      if (outcome) query.set("outcome", outcome);
      if (asked) query.set("person", asked);
      if (before) query.set("before", String(before));
      return apiClient.get<AuditPageData>(`/audit?${query}`);
    },
    [type, outcome, asked],
  );

  useEffect(() => {
    // An answer for filters that have since changed is dropped.
    let current = true;
    setData(null);
    fetchPage()
      .then((page) => current && setData(page))
      .catch((error: any) => toast.error(error.message || "Could not load the audit log."));
    return () => {
      current = false;
    };
  }, [fetchPage]);

  const older = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const page = await fetchPage(data.events[data.events.length - 1].id);
      setData({ ...page, events: [...data.events, ...page.events] });
    } catch (error: any) {
      toast.error(error.message || "Could not load older entries.");
    } finally {
      setBusy(false);
    }
  };

  const input = "px-3 py-2 rounded-institutional border border-brick/10 bg-surface text-sm";
  const button = "px-4 py-2 rounded-institutional border border-brick/20 text-brick text-xs font-black uppercase tracking-widest disabled:opacity-50";

  return (
    <div className="pt-8 pb-12 space-y-6">
      <h1 className="text-3xl font-black text-institutional-primary tracking-tight">Audit log</h1>

      <form
        className="flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setAsked(person.trim());
        }}
      >
        <select aria-label="Record" className={input} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All records</option>
          {(data?.types ?? (type ? [type] : [])).map((t) => (
            <option key={t} value={t}>{NAMES[t] ?? t}</option>
          ))}
        </select>
        <select aria-label="Outcome" className={input} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="">All outcomes</option>
          <option value="allowed">Done</option>
          <option value="denied">Refused</option>
          <option value="failed">Failed</option>
        </select>
        <input aria-label="Username" placeholder="Username" className={input} value={person}
          onChange={(e) => setPerson(e.target.value)} />
        <button type="submit" className={button}>Search</button>
      </form>

      {data === null && <p role="status" className="text-sm text-institutional-muted">Loading…</p>}
      {data?.events.length === 0 && <p className="text-sm text-institutional-muted">Nothing is recorded for this.</p>}

      <ul className="space-y-3">
        {data?.events.map((e) => {
          const fields = changed(e);
          return (
            <li key={e.id} className="bg-surface rounded-institutional border border-brick/10 p-4 space-y-2">
              <h2 className={`text-sm font-black ${e.outcome === "allowed" ? "text-institutional-primary" : "text-status-error"}`}>
                {titleOf(e)}
              </h2>
              <p className="text-xs text-institutional-muted">
                {new Date(e.at).toLocaleString()} {whoOf(e)}
              </p>
              {e.reason && <p className="text-sm text-institutional-primary">{e.reason}</p>}
              {fields.length > 0 && (
                <details>
                  <summary className="text-xs font-bold text-brick cursor-pointer">What changed</summary>
                  <table className="text-sm mt-2">
                    <thead>
                      <tr className="text-left text-[10px] uppercase tracking-widest text-institutional-muted">
                        <th scope="col" className="pr-6 py-1">Field</th>
                        <th scope="col" className="pr-6 py-1">Was</th>
                        <th scope="col" className="py-1">Now</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fields.map(({ field, was, now }) => (
                        <tr key={field} className="align-top">
                          <th scope="row" className="pr-6 py-1 text-left font-bold">{field}</th>
                          <td className="pr-6 py-1 text-institutional-muted break-all">{was}</td>
                          <td className="py-1 break-all">{now}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </li>
          );
        })}
      </ul>

      {data?.more && (
        <button type="button" disabled={busy} className={button} onClick={older}>Show older</button>
      )}
    </div>
  );
};

export default AuditPage;
