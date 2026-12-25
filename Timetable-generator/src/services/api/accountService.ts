import { apiClient } from "./apiClient";

export interface RoleOption {
  id: number;
  code: string;
  name: string;
}

export interface Account {
  id: number;
  username: string;
  roleId: number;
  roleCode: string;
  collegeId: number | null;
  departmentId: number | null;
  staffId: number | null;
  email: string | null;
  extraRoles: string[];
  disabled?: boolean;
}

export interface NewAccount {
  username: string;
  password: string;
  roleId: number;
  collegeId?: number;
  departmentId?: number;
  staffId?: number;
  email?: string;
}

const link = (id?: number) => (id ? { id } : undefined);

export const accountService = {
  getAll: async () =>
    (await apiClient.get("/auth/accounts")) as { roles: RoleOption[]; accounts: Account[] },

  create: async (account: NewAccount): Promise<void> => {
    await apiClient.post("/users/register", {
      username: account.username.trim(),
      password: account.password,
      role: { id: account.roleId },
      college: link(account.collegeId),
      department: link(account.departmentId),
      staff: link(account.staffId),
      email: account.email?.trim() || undefined,
    });
  },

  resetPassword: async (username: string, password: string): Promise<void> => {
    await apiClient.put(`/users/${encodeURIComponent(username)}/password`, { password });
  },

  changeOwnPassword: async (currentPassword: string, newPassword: string): Promise<void> => {
    await apiClient.post("/auth/password", { currentPassword, newPassword });
  },

  /** Changes what an account is and where it belongs; a field left out is cleared. */
  update: async (username: string, account: Omit<NewAccount, "username" | "password">): Promise<void> => {
    await apiClient.put(`/users/${encodeURIComponent(username)}`, {
      role: { id: account.roleId },
      college: link(account.collegeId),
      department: link(account.departmentId),
      staff: link(account.staffId),
      email: account.email?.trim() || undefined,
    });
  },

  setDisabled: async (username: string, disabled: boolean): Promise<void> => {
    await apiClient.put(`/users/${encodeURIComponent(username)}/status`, { disabled });
  },

  /** Replaces the roles held on top of the account's own. */
  setRoles: async (username: string, roles: string[]): Promise<void> => {
    await apiClient.put(`/users/${encodeURIComponent(username)}/roles`, { roles });
  },
};
