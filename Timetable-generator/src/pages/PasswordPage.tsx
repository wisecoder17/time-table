import React, { useState } from "react";
import { toast } from "react-toastify";
import { accountService } from "../services/api/accountService";

const FIELD =
  "w-full px-4 py-2.5 bg-page border border-brick/10 rounded-institutional text-sm font-bold text-institutional-primary focus:outline-none focus:ring-2 focus:ring-brick/20";
const EMPTY = { current: "", next: "", again: "" };
const FIELDS = [
  { name: "current", label: "Current password", complete: "current-password" },
  { name: "next", label: "New password", complete: "new-password" },
  { name: "again", label: "New password again", complete: "new-password" },
] as const;

const PasswordPage: React.FC = () => {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.next !== form.again) {
      toast.error("The two new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await accountService.changeOwnPassword(form.current, form.next);
      toast.success("Password changed.");
      setForm(EMPTY);
    } catch (err: any) {
      toast.error(err.message || "The password could not be changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 pt-8 max-w-md">
      <h1 className="text-3xl font-black text-institutional-primary tracking-tight">
        Change password
      </h1>
      <form
        onSubmit={save}
        className="bg-surface p-6 rounded-institutional border border-brick/10 shadow-sm space-y-4"
      >
        {FIELDS.map((field) => (
          <label key={field.name} className="block space-y-2">
            <span className="block text-[10px] font-black uppercase tracking-widest text-institutional-muted">
              {field.label}
            </span>
            <input
              className={FIELD}
              type="password"
              value={form[field.name]}
              onChange={(e) => setForm({ ...form, [field.name]: e.target.value })}
              required
              minLength={field.name === "current" ? undefined : 8}
              autoComplete={field.complete}
            />
          </label>
        ))}
        <button
          type="submit"
          disabled={busy}
          className="px-10 py-3 bg-brick text-white rounded-institutional text-[10px] font-black uppercase tracking-widest disabled:opacity-50"
        >
          Change password
        </button>
      </form>
    </div>
  );
};

export default PasswordPage;
