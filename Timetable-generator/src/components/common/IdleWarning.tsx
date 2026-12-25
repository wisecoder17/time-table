import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { useAuthStore } from "../../services/state/authStore";
import { authService } from "../../services/api/authService";
import { LAST_REQUEST } from "../../services/api/apiClient";

/**
 * The server ends a sign-in 60 minutes after its last request, and records that
 * at most once a minute: so warn at 55 and give up at 59.
 */
const WARN_AFTER = 55 * 60_000;
const END_AFTER = 59 * 60_000;

/** Shared by every tab, so work in one keeps the others quiet. */
const idleFor = () => Date.now() - Number(localStorage.getItem(LAST_REQUEST) || Date.now());

const IdleWarning: React.FC = () => {
  const { isAuthenticated } = useAuthStore();
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    // Reads the clock only: asking the server would itself keep the sign-in open.
    const look = () => {
      const idle = idleFor();
      if (idle >= END_AFTER) {
        setLeft(null);
        toast.info("You were signed out after an hour without activity.", { autoClose: false });
        authService.logout().catch(() => {});
      } else {
        setLeft(idle >= WARN_AFTER ? Math.ceil((END_AFTER - idle) / 60_000) : null);
      }
    };
    const timer = setInterval(look, 15_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [isAuthenticated]);

  if (!isAuthenticated || left === null) return null;

  const stay = async () => {
    try {
      await authService.refresh();
      setLeft(null);
    } catch {
      // A sign-in that already ended takes the screen back to the sign-in page.
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-title"
        aria-describedby="idle-text"
        className="bg-surface rounded-institutional shadow-xl p-6 max-w-sm space-y-3"
      >
        <h2 id="idle-title" className="text-base font-black text-institutional-primary">
          Are you still there?
        </h2>
        <p id="idle-text" className="text-sm text-institutional-secondary">
          You will be signed out in {left} {left === 1 ? "minute" : "minutes"}. Anything not saved will be lost.
        </p>
        <button
          type="button"
          autoFocus
          onClick={stay}
          className="px-5 py-2.5 bg-brick text-white rounded-institutional text-xs font-black uppercase tracking-widest"
        >
          Stay signed in
        </button>
      </div>
    </div>
  );
};

export default IdleWarning;
