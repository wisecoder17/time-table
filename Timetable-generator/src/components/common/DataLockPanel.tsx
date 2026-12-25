import React, { useState } from "react";
import { toast } from "react-toastify";
import { useDataLock } from "../../hooks/useDataLock";
import { useAuthStore } from "../../services/state/authStore";
import { hasRole } from "../../utils/roles";

/** On the overview: the officer opens or closes college reps' editing; reps see which it is. */
const DataLockPanel: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const { lock, locked, change } = useDataLock();
  const [busy, setBusy] = useState(false);
  const officer = hasRole(user, "EO");

  // Only those the lock concerns: who sets it, who sees the whole, and who it stops.
  if (!lock || !hasRole(user, "AD", "EO", "CR")) return null;

  const toggle = async () => {
    const question = locked
      ? "Unlock the data? College reps will be able to edit students and staff again."
      : "Lock the data? College reps will no longer be able to edit students and staff.";
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await change(!locked);
    } catch (error: any) {
      toast.error(error.message || "The lock was not changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="College data"
      className="bg-surface rounded-institutional border border-brick/10 p-5 flex flex-wrap items-center justify-between gap-4"
    >
      <div>
        <h2 className="text-xs font-black uppercase tracking-widest text-brick">
          College data: {locked ? "locked" : "open"}
        </h2>
        <p className="text-sm text-institutional-secondary mt-1">
          {locked ? "College reps cannot edit students or staff." : "College reps can edit students and staff."}
          {lock.changedBy && ` Set by ${lock.changedBy} on ${lock.changedAt?.slice(0, 10)}.`}
        </p>
      </div>
      {officer && (
        <button
          type="button"
          disabled={busy}
          onClick={toggle}
          className="px-5 py-2.5 bg-brick text-white rounded-institutional text-xs font-black uppercase tracking-widest disabled:opacity-50"
        >
          {locked ? "Unlock" : "Lock"}
        </button>
      )}
    </section>
  );
};

export default DataLockPanel;
