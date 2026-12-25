import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { apiClient } from "../services/api/apiClient";
import { useAuthStore } from "../services/state/authStore";
import { hasRole } from "../utils/roles";

/** Colleges, departments and programmes: the administrator edits, the exam officer reads. */

type Kind = "college" | "department" | "program";
type Row = Record<string, any> & { id: number; name: string };
type Data = Record<Kind, Row[]>;

interface Field {
  key: string;
  label: string;
  type?: "number";
  required?: boolean;
  /** Choose one of these records. */
  from?: Kind;
}

interface Section {
  title: string;
  one: string;
  fields: Field[];
  body: (form: Record<string, string>) => object;
  /** What else a delete takes with it. */
  cost: string;
}

const number = (value: string) => (value.trim() === "" ? null : Number(value));
const words = (value: string) => value.trim() || null;

const SECTIONS: Record<Kind, Section> = {
  college: {
    title: "Colleges",
    one: "college",
    fields: [
      { key: "code", label: "Code", required: true },
      { key: "name", label: "Name", required: true },
      { key: "type", label: "Type number", type: "number" },
      { key: "state", label: "State" },
    ],
    body: (f) => ({
      code: f.code.trim(),
      name: f.name.trim(),
      type: number(f.type),
      state: words(f.state),
    }),
    cost: "Its departments, programmes and venues are deleted with it.",
  },
  department: {
    title: "Departments",
    one: "department",
    fields: [
      { key: "code", label: "Code" },
      { key: "name", label: "Name", required: true },
      { key: "centreId", label: "College", from: "college", required: true },
    ],
    body: (f) => ({
      code: words(f.code),
      name: f.name.trim(),
      centre: { id: Number(f.centreId) },
    }),
    cost: "Its programmes are deleted with it.",
  },
  program: {
    title: "Programmes",
    one: "programme",
    fields: [
      { key: "code", label: "Code" },
      { key: "name", label: "Name", required: true },
      { key: "departmentId", label: "Department", from: "department", required: true },
      { key: "duration", label: "Years", type: "number" },
      { key: "totalCompulsoryUnits", label: "Compulsory units", type: "number" },
      { key: "totalRequiredUnits", label: "Required units", type: "number" },
      { key: "minElectiveUnits", label: "Minimum elective units", type: "number" },
      { key: "entryRequirements", label: "Entry requirements" },
    ],
    // An update replaces the programme, so every field is sent.
    body: (f) => ({
      code: words(f.code),
      name: f.name.trim(),
      department: { id: Number(f.departmentId) },
      duration: number(f.duration),
      totalCompulsoryUnits: number(f.totalCompulsoryUnits),
      totalRequiredUnits: number(f.totalRequiredUnits),
      minElectiveUnits: number(f.minElectiveUnits),
      entryRequirements: words(f.entryRequirements),
    }),
    cost: "Students already on it keep its name.",
  },
};

const KINDS = Object.keys(SECTIONS) as Kind[];

const blank = (kind: Kind) =>
  Object.fromEntries(SECTIONS[kind].fields.map((f) => [f.key, ""])) as Record<string, string>;

const inputClass =
  "w-full px-3 py-2 bg-page border border-brick/10 rounded-institutional text-sm font-bold text-institutional-primary";

const StructurePage: React.FC = () => {
  const { user } = useAuthStore();
  const canWrite = hasRole(user, "AD");
  const [kind, setKind] = useState<Kind>("college");
  const [data, setData] = useState<Data>({ college: [], department: [], program: [] });
  const [form, setForm] = useState(blank("college"));
  const [editing, setEditing] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const section = SECTIONS[kind];

  const load = async () => {
    try {
      const [college, department, program] = await Promise.all(
        KINDS.map((k) => apiClient.get(`/${k}/get`) as Promise<Row[]>),
      );
      setData({ college, department, program });
    } catch (err: any) {
      toast.error(err.message || "The records could not be loaded.");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const stopEditing = (next: Kind = kind) => {
    setEditing(null);
    setForm(blank(next));
  };

  const open = (next: Kind) => {
    setKind(next);
    stopEditing(next);
  };

  const startEditing = (row: Row) => {
    setEditing(row);
    setForm(
      Object.fromEntries(section.fields.map((f) => [f.key, String(row[f.key] ?? "")])),
    );
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  };

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      stopEditing();
      await load();
    } catch (err: any) {
      toast.error(err.message || "That could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const body = section.body(form);
    run(
      () =>
        editing
          ? apiClient.put(`/${kind}/update/${editing.id}`, body)
          : apiClient.post(`/${kind}/post`, body),
      `The ${section.one} was ${editing ? "updated" : "added"}.`,
    );
  };

  const remove = (row: Row) => {
    const question = `Delete the ${section.one} "${row.name}"? ${section.cost} This cannot be undone.`;
    if (!window.confirm(question)) return;
    run(() => apiClient.delete(`/${kind}/delete/${row.id}`), `The ${section.one} was deleted.`);
  };

  const shown = (row: Row, field: Field) =>
    field.from
      ? (data[field.from].find((r) => r.id === row[field.key])?.name ?? "—")
      : (row[field.key] ?? "—");

  return (
    <div className="pt-8 pb-12 space-y-6">
      <h1 className="text-3xl font-black text-institutional-primary tracking-tight">
        Colleges &amp; Departments
      </h1>

      <div className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === kind}
            onClick={() => open(k)}
            className={`px-4 py-2 rounded-institutional text-xs font-black uppercase tracking-widest ${
              k === kind ? "bg-brick text-white" : "bg-surface text-brick border border-brick/10"
            }`}
          >
            {SECTIONS[k].title}
          </button>
        ))}
      </div>

      {canWrite && (
        <form onSubmit={save} className="bg-surface p-6 rounded-institutional border border-brick/10">
          <h2 className="text-xs font-black uppercase tracking-widest text-brick mb-4">
            {editing ? `Edit ${editing.name}` : `New ${section.one}`}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {section.fields.map((field) => {
              const id = `structure-${kind}-${field.key}`;
              const common = {
                id,
                required: field.required,
                className: inputClass,
                value: form[field.key] ?? "",
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
                  setForm({ ...form, [field.key]: e.target.value }),
              };
              return (
                <div key={id} className="space-y-1">
                  <label htmlFor={id} className="block text-[10px] font-black uppercase tracking-widest text-institutional-muted">
                    {field.label}
                  </label>
                  {field.from ? (
                    <select {...common}>
                      <option value="">Choose…</option>
                      {data[field.from].map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input {...common} type={field.type ?? "text"} />
                  )}
                </div>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={busy}
            className="mt-5 px-6 py-3 bg-brick text-white rounded-institutional text-[10px] font-black uppercase tracking-widest disabled:opacity-50"
          >
            {editing ? "Save changes" : `Add ${section.one}`}
          </button>
          {editing && (
            <button type="button" onClick={() => stopEditing()} className="ml-4 text-xs font-bold">
              Cancel
            </button>
          )}
        </form>
      )}

      <div className="bg-surface rounded-institutional border border-brick/10 overflow-x-auto min-w-0">
        <table className="institutional-table w-full">
          <thead>
            <tr>
              {section.fields.map((f) => (
                <th key={f.key}>{f.label}</th>
              ))}
              {canWrite && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {data[kind].map((row) => (
              <tr key={row.id}>
                {section.fields.map((f) => (
                  <td key={f.key} className="text-sm">
                    {shown(row, f)}
                  </td>
                ))}
                {canWrite && (
                  <td className="whitespace-nowrap space-x-3">
                    <button
                      type="button"
                      aria-label={`Edit ${row.name}`}
                      onClick={() => startEditing(row)}
                      className="text-xs font-bold text-brick underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${row.name}`}
                      disabled={busy}
                      onClick={() => remove(row)}
                      className="text-xs font-bold text-status-error underline"
                    >
                      Delete
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default StructurePage;
