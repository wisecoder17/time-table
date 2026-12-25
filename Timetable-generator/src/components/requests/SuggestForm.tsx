import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { CATEGORIES, FIELD_LABELS, Kind, requestService } from "../../services/api/requestService";
import { courseService } from "../../services/api/courseService";
import { venueService } from "../../services/api/venueService";
import { useAuthStore } from "../../services/state/authStore";

const FIELDS: Record<Kind, { key: string; number?: boolean; required?: boolean }[]> = {
  course: [
    { key: "code", required: true },
    { key: "title", required: true },
    { key: "unit", number: true },
    { key: "semester", number: true },
    { key: "enrollmentCount", number: true },
  ],
  venue: [
    { key: "venueCode", required: true },
    { key: "name", required: true },
    { key: "capacity", number: true, required: true },
    { key: "actualCapacity", number: true },
  ],
};

interface Props {
  kind: Kind;
  /** The row it was opened from, if any. */
  record?: any;
  onClose: () => void;
}

const input = "w-full px-3 py-2 rounded-institutional border border-brick/10 bg-surface text-sm read-only:opacity-60";
const caption = "block text-[10px] font-black uppercase tracking-widest text-institutional-muted mb-1";

/** Asks for a change to a course or venue, or reports a problem with one. */
const SuggestForm: React.FC<Props> = ({ kind, record, onClose }) => {
  const user = useAuthStore((state) => state.user);
  const keyOf = (r: any) => String(kind === "course" ? r.code : r.id);
  const labelOf = (r: any) => (kind === "course" ? `${r.code} ${r.title}` : `${r.venueCode} ${r.name}`);
  const filled = (from: any) =>
    Object.fromEntries(FIELDS[kind].map((f) => [f.key, from?.[f.key] == null ? "" : String(from[f.key])]));

  const [what, setWhat] = useState<"change" | "add" | "report">(record ? "change" : "add");
  const [values, setValues] = useState<Record<string, string>>(filled(record));
  const [category, setCategory] = useState("wrong_code");
  const [chosen, setChosen] = useState<string[]>(record ? [keyOf(record)] : []);
  const [options, setOptions] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (what !== "report") return;
    const load: Promise<any[]> = kind === "course" ? courseService.getAll() : venueService.getAll();
    load
      .then((all) => setOptions(kind === "venue" ? all.filter((v) => v.centreId === user?.collegeId) : all))
      .catch((error: any) => toast.error(error.message || "Could not load the list."));
  }, [what, kind, user?.collegeId]);

  const rule = CATEGORIES.find((c) => c.value === category)!;
  const wanted = search.trim().toLowerCase();
  const matches = options.filter((r) => chosen.includes(keyOf(r)) || (wanted && labelOf(r).toLowerCase().includes(wanted)));

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    const proposed = Object.fromEntries(
      FIELDS[kind]
        // A change sends only what was edited: the list behind this form may be out of date.
        .filter((f) => values[f.key] !== "" && (what === "add" || values[f.key] !== filled(record)[f.key]))
        .map((f) => [f.key, f.number ? Number(values[f.key]) : values[f.key]]),
    );
    try {
      await requestService.create(
        what === "report"
          ? { type: "report", kind, category, records: chosen, reason }
          : { type: "change", kind, action: what, recordKey: what === "change" ? keyOf(record) : undefined, proposed, reason },
      );
      toast.success("Sent. You can follow it under Requests.");
      onClose();
    } catch (error: any) {
      toast.error(error.message || "It could not be sent.");
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="suggest-heading"
        onSubmit={send}
        className="bg-surface rounded-institutional shadow-xl p-6 w-full max-w-lg max-h-full overflow-y-auto space-y-4 text-left"
      >
        <h2 id="suggest-heading" className="text-base font-black text-institutional-primary">
          {record ? labelOf(record) : `New request about a ${kind}`}
        </h2>

        <div>
          <label htmlFor="suggest-what" className={caption}>What do you want to do?</label>
          <select id="suggest-what" autoFocus className={input} value={what}
            onChange={(e) => {
              const next = e.target.value as typeof what;
              setWhat(next);
              setValues(filled(next === "change" ? record : null));
            }}>
            {record && <option value="change">Suggest a change to this {kind}</option>}
            <option value="add">Suggest a new {kind}</option>
            <option value="report">Report a problem</option>
          </select>
        </div>

        {what === "report" ? (
          <>
            <div>
              <label htmlFor="suggest-category" className={caption}>Problem</label>
              <select id="suggest-category" className={input} value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.filter((c) => c.kinds.includes(kind)).map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <fieldset>
              <legend className={caption}>
                Which {kind}s{rule.least > 1 ? ` (at least ${rule.least})` : rule.least === 0 ? " (optional)" : ""}
              </legend>
              <input type="search" aria-label={`Find a ${kind}`} placeholder={`Type to find a ${kind}`} className={input}
                value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="mt-2 max-h-40 overflow-y-auto space-y-1">
                {matches.map((r) => {
                  const key = keyOf(r);
                  return (
                    <label key={key} className="flex items-center gap-2 text-sm text-institutional-primary">
                      <input type="checkbox" checked={chosen.includes(key)}
                        onChange={(e) => setChosen(e.target.checked ? [...chosen, key] : chosen.filter((k) => k !== key))} />
                      {labelOf(r)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {FIELDS[kind].map((f) => (
              <div key={f.key} className={f.key === "title" || f.key === "name" ? "col-span-2" : ""}>
                <label htmlFor={`suggest-${f.key}`} className={caption}>{FIELD_LABELS[f.key]}</label>
                <input id={`suggest-${f.key}`} className={input} type={f.number ? "number" : "text"} min={f.number ? 0 : undefined}
                  required={f.required} readOnly={what === "change" && f.key === "code"}
                  value={values[f.key]} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
              </div>
            ))}
          </div>
        )}

        <div>
          <label htmlFor="suggest-reason" className={caption}>{what === "report" ? "What is wrong?" : "Why?"}</label>
          <textarea id="suggest-reason" required maxLength={1000} rows={3} className={input}
            value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-black uppercase tracking-widest text-brick">
            Cancel
          </button>
          <button type="submit" disabled={sending}
            className="px-5 py-2.5 bg-brick text-white rounded-institutional text-xs font-black uppercase tracking-widest disabled:opacity-50">
            Send
          </button>
        </div>
      </form>
    </div>
  );
};

export default SuggestForm;
