import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { apiClient } from "../../services/api/apiClient";
import { useAuthStore } from "../../services/state/authStore";
import { hasRole } from "../../utils/roles";

interface Run {
  id: number;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  requestedBy: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  message: string | null;
}

const LABEL: Record<Run["status"], string> = {
  queued: "Waiting for the generator",
  running: "Running",
  done: "Finished",
  failed: "Failed",
  cancelled: "Cancelled",
};

const when = (stamp: string) => new Date(stamp).toLocaleString();

/**
 * The latest timetable runs. Read on opening, after a new request (`version`) and
 * on Refresh, never on a timer: that would keep an idle sign-in alive.
 */
const RunStatus: React.FC<{ version?: number }> = ({ version = 0 }) => {
  const user = useAuthStore((state) => state.user);
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    apiClient
      .get<Run[]>("/runs")
      .then(setRuns)
      .catch((error: any) => toast.error(error.message || "Could not load the runs."));
  }, []);
  useEffect(load, [load, version]);

  const cancel = async (id: number) => {
    if (!window.confirm(`Cancel run ${id}?`)) return;
    setBusy(true);
    try {
      await apiClient.post(`/runs/${id}/cancel`, {});
      toast.success("Run cancelled.");
    } catch (error: any) {
      toast.error(error.message || "The run was not cancelled.");
    } finally {
      setBusy(false);
      load();
    }
  };

  if (!runs) return null;
  const [latest, ...earlier] = runs;
  const open = latest?.status === "queued" || latest?.status === "running";
  const button = "px-4 py-2 rounded-institutional border border-brick/20 text-brick text-xs font-black uppercase tracking-widest disabled:opacity-50";

  return (
    <section aria-label="Timetable runs" className="bg-surface rounded-institutional border border-brick/10 p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-black text-institutional-primary">
          {latest ? `Run ${latest.id}: ${LABEL[latest.status]}` : "No timetable has been requested yet."}
        </h2>
        <div className="flex gap-2">
          {latest?.status === "done" && (
            <Link className={button} to={`/runs/${latest.id}`}>View timetable</Link>
          )}
          {open && hasRole(user, "EO") && (
            <button type="button" className={button} disabled={busy} onClick={() => cancel(latest.id)}>
              Cancel run
            </button>
          )}
          <button type="button" className={button} onClick={load}>Refresh</button>
        </div>
      </div>
      {latest && (
        <p className="text-xs text-institutional-muted">
          Asked for by {latest.requestedBy} on {when(latest.createdAt)}
          {latest.finishedAt ? `, ended ${when(latest.finishedAt)}` : ""}
        </p>
      )}
      {latest?.message && <p className="text-sm text-institutional-primary">{latest.message}</p>}
      {earlier.length > 0 && (
        <details>
          <summary className="text-xs font-bold text-brick cursor-pointer">Earlier runs</summary>
          <ul className="mt-2 space-y-1 text-xs text-institutional-secondary">
            {earlier.map((run) => (
              <li key={run.id}>
                Run {run.id}: {LABEL[run.status]}, {when(run.createdAt)} by {run.requestedBy}
                {run.status === "done" && (
                  <> <Link className="text-brick underline" to={`/runs/${run.id}`}>View timetable {run.id}</Link></>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};

export default RunStatus;
