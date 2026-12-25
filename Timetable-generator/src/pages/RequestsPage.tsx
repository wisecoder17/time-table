import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { CATEGORIES, ChangeRequest, FIELD_LABELS, Kind, requestService, Step } from "../services/api/requestService";
import SuggestForm from "../components/requests/SuggestForm";
import { useAuthStore } from "../services/state/authStore";
import { hasRole } from "../utils/roles";

const TONE: Record<ChangeRequest["status"], string> = {
  open: "bg-gold/30 text-institutional-primary",
  accepted: "bg-status-success/15 text-status-success",
  resolved: "bg-status-success/15 text-status-success",
  declined: "bg-status-error/10 text-status-error",
  withdrawn: "bg-page text-institutional-muted",
};

const when = (stamp: string | null) => (stamp ?? "").slice(0, 10);

const titleOf = (r: ChangeRequest) => {
  const names = r.records.map((record) => record.label).join(", ");
  if (r.type === "change") return r.action === "add" ? `New ${r.kind}: ${names}` : `Change to ${names}`;
  const category = CATEGORIES.find((c) => c.value === r.category)?.label ?? "Report";
  return names ? `${category}: ${names}` : category;
};

const STEPS: Record<Step, string> = { accept: "Accepted", resolve: "Resolved", decline: "Declined", withdraw: "Withdrawn" };

/** Suggested changes and reported problems. Deciders see all of them; others their own. */
const RequestsPage: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const decides = hasRole(user, "AD", "EO");
  const [requests, setRequests] = useState<ChangeRequest[] | null>(null);
  const [status, setStatus] = useState("open");
  const [type, setType] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [adding, setAdding] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    requestService
      .getAll()
      .then(setRequests)
      .catch((error: any) => toast.error(error.message || "Could not load the requests."));
  }, []);
  useEffect(load, [load]);

  const close = async (r: ChangeRequest, step: Step) => {
    setBusy(true);
    try {
      await requestService.close(r.id, step, notes[r.id] ?? "");
      toast.success(`${STEPS[step]}.`);
    } catch (error: any) {
      toast.error(error.message || "That did not work.");
    } finally {
      setBusy(false);
      load();
    }
  };

  // Waiting ones oldest first; the history newest first.
  const shown = (requests ?? []).filter((r) => (status === "all" || r.status === "open") && (!type || r.type === type));
  if (status === "all") shown.reverse();

  const button = "px-4 py-2 rounded-institutional text-xs font-black uppercase tracking-widest disabled:opacity-50";
  const outline = `${button} border border-brick/20 text-brick`;
  const select = "px-3 py-2 rounded-institutional border border-brick/10 bg-surface text-sm";

  return (
    <div className="pt-8 pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-black text-institutional-primary tracking-tight">Requests</h1>
        {!decides && (
          <div className="flex gap-2">
            <button type="button" className={outline} onClick={() => setAdding("course")}>New course request</button>
            {hasRole(user, "CR") && (
              <button type="button" className={outline} onClick={() => setAdding("venue")}>New venue request</button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <select aria-label="Status" className={select} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">Open</option>
          <option value="all">All</option>
        </select>
        <select aria-label="Type" className={select} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Changes and reports</option>
          <option value="change">Changes</option>
          <option value="report">Reports</option>
        </select>
      </div>

      {requests === null && <p role="status" className="text-sm text-institutional-muted">Loading…</p>}
      {requests !== null && shown.length === 0 && (
        <p className="text-sm text-institutional-muted">
          {status === "open" ? "Nothing is waiting." : "There are no requests yet."}
        </p>
      )}

      <ul className="space-y-4">
        {shown.map((r) => {
          const open = r.status === "open";
          return (
            <li key={r.id} aria-label={titleOf(r)} className="bg-surface rounded-institutional border border-brick/10 p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${TONE[r.status]}`}>
                  {r.status}
                </span>
                <h2 className="text-sm font-black text-institutional-primary">#{r.id} {titleOf(r)}</h2>
              </div>
              <p className="text-xs text-institutional-muted">Opened by {r.requestedBy} on {when(r.createdAt)}</p>
              <p className="text-sm text-institutional-primary whitespace-pre-wrap">{r.reason}</p>

              {r.proposed && (
                <table className="text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-widest text-institutional-muted">
                      <th scope="col" className="pr-6 py-1">Field</th>
                      {r.before && <th scope="col" className="pr-6 py-1">Was</th>}
                      <th scope="col" className="py-1">Proposed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(r.proposed).filter(([field]) => FIELD_LABELS[field]).map(([field, value]) => (
                      <tr key={field}>
                        <th scope="row" className="pr-6 py-1 text-left font-bold">{FIELD_LABELS[field]}</th>
                        {r.before && <td className="pr-6 py-1 line-through text-institutional-muted">{r.before[field] ?? "empty"}</td>}
                        <td className="py-1 font-bold text-status-success">{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {!open && (
                <p className="text-xs text-institutional-secondary border-l-2 border-brick/20 pl-3">
                  <span className="capitalize">{r.status}</span> by {r.decidedBy} on {when(r.decidedAt)}
                  {r.note ? `: ${r.note}` : ""}
                </p>
              )}

              {open && decides && (
                <div className="space-y-2">
                  {r.type === "report" && (
                    <p className="text-xs font-bold">
                      {r.category === "clash" && hasRole(user, "EO") ? (
                        <Link className="text-brick underline" to="/settings">Open the scheduling rules</Link>
                      ) : (
                        <Link className="text-brick underline" to={`/${r.kind}s`}>Open {r.kind}s</Link>
                      )}
                      {r.category === "wrong_code" && r.kind === "course" &&
                        " — a course code cannot be edited, and deleting a course removes its registrations."}
                    </p>
                  )}
                  <textarea aria-label={`Note on request ${r.id}`} rows={2} maxLength={500}
                    placeholder={r.type === "change" ? "Note (needed to decline)" : "What was done, or why not"}
                    className="w-full px-3 py-2 rounded-institutional border border-brick/10 bg-surface text-sm"
                    value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} className={`${button} bg-brick text-white`}
                      onClick={() => close(r, r.type === "change" ? "accept" : "resolve")}>
                      {r.type === "change" ? "Accept" : "Resolve"}
                    </button>
                    <button type="button" disabled={busy} className={outline} onClick={() => close(r, "decline")}>
                      Decline
                    </button>
                  </div>
                </div>
              )}
              {open && r.mine && !decides && (
                <button type="button" disabled={busy} className={outline} onClick={() => close(r, "withdraw")}>
                  Withdraw
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {adding && (
        <SuggestForm kind={adding} onClose={() => { setAdding(null); load(); }} />
      )}
    </div>
  );
};

export default RequestsPage;
