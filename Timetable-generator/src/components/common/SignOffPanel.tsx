import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { apiClient } from "../../services/api/apiClient";
import { useAuthStore } from "../../services/state/authStore";
import { hasRole } from "../../utils/roles";

interface College {
  id: number;
  code: string;
  name: string | null;
  signedBy: string | null;
  signedAt: string | null;
}

interface SignOffs {
  session: string | null;
  semester: number | null;
  colleges: College[];
}

const button = "px-4 py-2 rounded-institutional text-xs font-black uppercase tracking-widest disabled:opacity-50";

/** On the overview: a college rep confirms the college's data; the officer sees who has. */
const SignOffPanel: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const concerned = hasRole(user, "AD", "EO", "CR");
  const officer = hasRole(user, "EO");
  const rep = hasRole(user, "CR") && !hasRole(user, "AD", "EO");
  const [data, setData] = useState<SignOffs | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!concerned) return;
    apiClient
      .get<SignOffs>("/signoffs")
      .then(setData)
      .catch((error: any) => toast.error(error.message || "Could not load the sign-offs."));
  }, [concerned]);

  if (!concerned || !data?.session || !data.colleges.length) return null;
  const term = `${data.session}, semester ${data.semester}`;

  const send = async (question: string, call: () => Promise<SignOffs>) => {
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      setData(await call());
    } catch (error: any) {
      toast.error(error.message || "The sign-off was not changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="College sign-off" className="bg-surface rounded-institutional border border-brick/10 p-5 space-y-3">
      <h2 className="text-xs font-black uppercase tracking-widest text-brick">College sign-off for {term}</h2>
      <ul className="space-y-2">
        {data.colleges.map((college) => (
          <li key={college.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-institutional-primary">
              <span className="font-black">{college.name || college.code}</span>
              {college.signedBy
                ? `: confirmed by ${college.signedBy} on ${college.signedAt?.slice(0, 10)}.`
                : ": not confirmed."}
            </span>
            {rep && !college.signedBy && (
              <button
                type="button"
                disabled={busy}
                className={`${button} bg-brick text-white`}
                onClick={() =>
                  send(
                    `Confirm that your college's students, staff and course registrations for ${term} are complete and correct?`,
                    () => apiClient.post<SignOffs>("/signoffs", {}),
                  )
                }
              >
                Confirm our data
              </button>
            )}
            {officer && college.signedBy && (
              <button
                type="button"
                disabled={busy}
                className={`${button} border border-brick/20 text-brick`}
                onClick={() =>
                  send(`Ask ${college.code} to confirm again?`, () => apiClient.delete<SignOffs>(`/signoffs/${college.id}`))
                }
              >
                Reset {college.code}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default SignOffPanel;
