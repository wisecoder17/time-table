import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { Account, accountService, RoleOption } from "../services/api/accountService";
import { authService } from "../services/api/authService";
import { collegeService } from "../services/api/collegeService";
import { departmentService } from "../services/api/departmentService";
import { staffService } from "../services/api/staffService";
import { useAuthStore } from "../services/state/authStore";
import { Centre, Department, Staff } from "../types/institutional";
import { hasRole } from "../utils/roles";

const ROLE_NAMES: Record<string, string> = {
  AD: "Administrator",
  EO: "Exam officer",
  CR: "College rep",
  DR: "Department rep",
  ST: "Lecturer",
};

const EMPTY = {
  username: "",
  password: "",
  roleId: "",
  collegeId: "",
  departmentId: "",
  staffId: "",
  email: "",
};

const FIELD =
  "w-full px-4 py-2.5 bg-page border border-brick/10 rounded-institutional text-sm font-bold text-institutional-primary focus:outline-none focus:ring-2 focus:ring-brick/20";
const CARD = "bg-surface p-6 rounded-institutional border border-brick/10 shadow-sm";

const Field: React.FC<{ label: string; children: React.ReactElement }> = ({ label, children }) => (
  <label className="block space-y-2">
    <span className="block text-[10px] font-black uppercase tracking-widest text-institutional-muted">
      {label}
    </span>
    {children}
  </label>
);

const Accounts: React.FC = () => {
  const me = useAuthStore((state) => state.user);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [colleges, setColleges] = useState<Centre[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  /** The account the form is changing; null when it is creating one. */
  const [editing, setEditing] = useState<Account | null>(null);
  const [resetting, setResetting] = useState<{ username: string; password: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await accountService.getAll();
      setAccounts(data.accounts);
      setRoles(data.roles);
    } catch (err: any) {
      toast.error(err.message || "Accounts could not be loaded.");
    }
  }, []);

  useEffect(() => {
    load();
    Promise.all([collegeService.getAll(), departmentService.getAll(), staffService.getAll()])
      .then(([c, d, s]) => {
        setColleges(c);
        setDepartments(d);
        setStaff(s);
      })
      .catch((err: any) => toast.error(err.message || "Colleges and staff could not be loaded."));
  }, [load]);

  const role = roles.find((r) => String(r.id) === form.roleId)?.code;
  const collegeId = Number(form.collegeId) || undefined;

  const set = (name: keyof typeof EMPTY) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { value } = e.target;
    setForm((f) => ({
      ...f,
      [name]: value,
      // A department or staff record of another college no longer fits.
      ...(name === "collegeId" ? { departmentId: "", staffId: "" } : {}),
    }));
  };

  const stopEditing = () => {
    setEditing(null);
    setForm(EMPTY);
  };

  const startEditing = (account: Account) => {
    setEditing(account);
    setForm({
      ...EMPTY,
      username: account.username,
      roleId: String(account.roleId ?? ""),
      collegeId: String(account.collegeId ?? ""),
      departmentId: String(account.departmentId ?? ""),
      staffId: String(account.staffId ?? ""),
      email: account.email ?? "",
    });
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const fields = {
      roleId: Number(form.roleId),
      collegeId,
      departmentId: Number(form.departmentId) || undefined,
      staffId: Number(form.staffId) || undefined,
      email: form.email,
    };
    const newRole = roles.find((r) => r.id === fields.roleId)?.code;
    const elevated = (newRole === "AD" || newRole === "EO") && fields.roleId !== editing?.roleId;
    if (elevated && !window.confirm(`Give ${form.username.trim()} the ${ROLE_NAMES[newRole]} role?`)) return;
    const losingOwnAdmin =
      editing?.username === me?.username &&
      roles.find((r) => r.id === editing?.roleId)?.code === "AD" &&
      newRole !== "AD" &&
      !editing?.extraRoles.includes("AD");
    if (losingOwnAdmin && !window.confirm("Remove your own Administrator role? You will lose this screen.")) return;
    setBusy(true);
    try {
      if (editing) {
        await accountService.update(editing.username, fields);
        toast.success(`Account ${editing.username} updated.`);
        if (editing.username === me?.username) await authService.refresh();
        stopEditing();
      } else {
        await accountService.create({ username: form.username, password: form.password, ...fields });
        toast.success(`Account ${form.username.trim()} created.`);
        setForm(EMPTY);
      }
      await load();
    } catch (err: any) {
      toast.error(err.message || "The account could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const setDisabled = async (account: Account) => {
    const disabled = !account.disabled;
    if (disabled && !window.confirm(`Disable ${account.username}? They are signed out and cannot sign in.`)) return;
    setBusy(true);
    try {
      await accountService.setDisabled(account.username, disabled);
      toast.success(`${account.username} ${disabled ? "disabled" : "enabled"}.`);
      await load();
    } catch (err: any) {
      toast.error(err.message || "The account could not be changed.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (account: Account, code: string) => {
    const adding = !account.extraRoles.includes(code);
    const own = account.username === me?.username;
    // These two reach the whole university, so a stray click should not give them.
    const question = adding && (code === "AD" || code === "EO")
      ? `Give ${account.username} the ${ROLE_NAMES[code]} role?`
      : !adding && own && code === "AD"
        ? "Remove your own Administrator role? You will lose access to this screen."
        : null;
    if (question && !window.confirm(question)) return;
    const next = account.extraRoles.includes(code)
      ? account.extraRoles.filter((c) => c !== code)
      : [...account.extraRoles, code];
    setBusy(true);
    try {
      await accountService.setRoles(account.username, next);
      toast.success(`Roles updated for ${account.username}.`);
      if (account.username === me?.username) await authService.refresh();
      // Giving up your own administrator role ends your access to this list.
      if (account.username !== me?.username || code !== "AD") await load();
    } catch (err: any) {
      toast.error(err.message || "The roles could not be changed.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetting) return;
    setBusy(true);
    try {
      await accountService.resetPassword(resetting.username, resetting.password);
      toast.success(`Password reset for ${resetting.username}.`);
      setResetting(null);
    } catch (err: any) {
      toast.error(err.message || "The password could not be reset.");
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (account: Account) =>
    [
      colleges.find((c) => c.id === account.collegeId)?.name,
      departments.find((d) => d.id === account.departmentId)?.name,
    ]
      .filter(Boolean)
      .join(" · ") || "—";

  return (
    <div className="space-y-8 pt-8">
      <h1 className="text-3xl font-black text-institutional-primary tracking-tight">
        Accounts & Roles
      </h1>

      <form onSubmit={save} className={`${CARD} space-y-6`}>
        <h2 className="text-xs font-black uppercase tracking-widest text-brick">
          {editing ? `Edit ${editing.username}` : "New account"}
        </h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {!editing && (
          <>
            <Field label="Username">
              <input className={FIELD} value={form.username} onChange={set("username")} required minLength={3} autoComplete="off" />
            </Field>
            <Field label="Initial password">
              <input className={FIELD} type="password" value={form.password} onChange={set("password")} required minLength={8} autoComplete="new-password" />
            </Field>
          </>
          )}
          <Field label="Email (optional)">
            <input className={FIELD} type="email" value={form.email} onChange={set("email")} />
          </Field>
          <Field label="Role">
            <select className={FIELD} value={form.roleId} onChange={set("roleId")} required>
              <option value="">Select role</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {ROLE_NAMES[r.code] ?? r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="College">
            <select className={FIELD} value={form.collegeId} onChange={set("collegeId")} required={role === "CR" || role === "DR"}>
              <option value="">None</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Department">
            <select className={FIELD} value={form.departmentId} onChange={set("departmentId")} required={role === "DR"}>
              <option value="">None</option>
              {departments
                .filter((d) => d.collegeId === collegeId)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Staff record (lecturers)">
            <select className={FIELD} value={form.staffId} onChange={set("staffId")}>
              <option value="">Not linked</option>
              {staff
                .filter((s) => !collegeId || s.collegeId === collegeId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {`${s.surname} ${s.firstname ?? ""}`.trim()}
                  </option>
                ))}
            </select>
          </Field>
        </div>
        {role === "ST" && !form.staffId && (
          <p className="text-xs font-bold text-brick">
            A lecturer with no staff record sees an empty staff list.
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="px-10 py-3 bg-brick text-white rounded-institutional text-[10px] font-black uppercase tracking-widest disabled:opacity-50"
        >
          {editing ? "Save changes" : "Create account"}
        </button>
        {editing && (
          <button type="button" onClick={stopEditing} className="ml-4 text-xs font-bold">
            Cancel
          </button>
        )}
      </form>

      <div className="institutional-table-container overflow-x-auto">
        <table className="institutional-table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Main role</th>
              <th>College · department</th>
              <th>Added roles</th>
              <th>Password</th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id}>
                <td className="font-mono text-brick font-black">
                  {account.username}
                  {account.disabled && (
                    <span className="ml-2 text-[10px] uppercase text-status-error">Disabled</span>
                  )}
                </td>
                <td className="text-sm font-bold">
                  {ROLE_NAMES[account.roleCode] ?? account.roleCode}
                </td>
                <td className="text-xs">{nameOf(account)}</td>
                <td>
                  <div className="flex flex-wrap gap-4">
                    {roles
                      .filter((r) => r.id !== account.roleId)
                      .map((r) => (
                        <label key={r.id} className="flex items-center gap-1.5 text-xs font-bold">
                          <input
                            type="checkbox"
                            aria-label={`${account.username}: ${ROLE_NAMES[r.code] ?? r.name}`}
                            checked={account.extraRoles.includes(r.code)}
                            disabled={busy}
                            onChange={() => toggle(account, r.code)}
                          />
                          {ROLE_NAMES[r.code] ?? r.name}
                        </label>
                      ))}
                  </div>
                </td>
                <td>
                  {account.username === me?.username ? (
                    <Link to="/password" className="text-xs font-bold text-brick underline">
                      Change mine
                    </Link>
                  ) : resetting?.username === account.username ? (
                    <form onSubmit={reset} className="flex flex-wrap items-center gap-2">
                      <input
                        className={`${FIELD} !w-44`}
                        type="password"
                        aria-label={`New password for ${account.username}`}
                        value={resetting.password}
                        onChange={(e) => setResetting({ ...resetting, password: e.target.value })}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        autoFocus
                      />
                      <button type="submit" disabled={busy} className="text-xs font-black text-brick">
                        Save
                      </button>
                      <button type="button" onClick={() => setResetting(null)} className="text-xs font-bold">
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setResetting({ username: account.username, password: "" })}
                      className="text-xs font-bold text-brick underline"
                    >
                      Reset
                    </button>
                  )}
                </td>
                <td className="whitespace-nowrap space-x-3">
                  <button type="button" onClick={() => startEditing(account)} className="text-xs font-bold text-brick underline">
                    Edit
                  </button>
                  {account.username !== me?.username && (
                    <button type="button" disabled={busy} onClick={() => setDisabled(account)} className="text-xs font-bold text-brick underline">
                      {account.disabled ? "Enable" : "Disable"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const AccountsPage: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  return hasRole(user, "AD") ? (
    <Accounts />
  ) : (
    <p className="pt-8 text-sm font-bold text-brick">
      Only an administrator can manage accounts.
    </p>
  );
};

export default AccountsPage;
