import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { apiClient } from "../../services/api/apiClient";

interface Gap {
  id: string;
  level: "blocker" | "warning";
  message: string;
  page: string;
  examples: string[];
}

interface Result {
  session: string | null;
  semester: number | null;
  gaps: Gap[];
}

/** Gaps in the data for one settings record. Advisory: it does not stop a run. */
const DataChecks: React.FC<{ settingsId?: number | null }> = ({ settingsId }) => {
  const [result, setResult] = useState<Result | null>(null);

  const load = useCallback(() => {
    apiClient
      .get<Result>(settingsId ? `/checks?settingsId=${settingsId}` : "/checks")
      .then(setResult)
      .catch((error: any) => toast.error(error.message || "Could not check the data."));
  }, [settingsId]);
  useEffect(load, [load]);

  if (!result) return null;
  const { session, semester, gaps } = result;

  return (
    <section aria-label="Data checks" className="bg-surface rounded-institutional border border-brick/10 p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-black text-institutional-primary">
          Data checks{session ? ` for ${session}, semester ${semester}` : ""}
        </h2>
        <button type="button" onClick={load}
          className="px-4 py-2 rounded-institutional border border-brick/20 text-brick text-xs font-black uppercase tracking-widest">
          Check again
        </button>
      </div>
      {gaps.length === 0 ? (
        <p className="text-sm text-institutional-primary">No gaps found in what is checked.</p>
      ) : (
        <ul className="space-y-2">
          {gaps.map((gap) => (
            <li key={gap.id} className="text-sm text-institutional-primary">
              <span className={`font-black ${gap.level === "blocker" ? "text-status-error" : "text-brick"}`}>
                {gap.level === "blocker" ? "Must fix: " : "Check: "}
              </span>
              {gap.message} <Link className="underline text-brick" to={gap.page}>Open</Link>
              {gap.examples.length > 0 && (
                <div className="text-xs text-institutional-muted">For example {gap.examples.join(", ")}</div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default DataChecks;
