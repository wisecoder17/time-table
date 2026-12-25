import { apiClient } from "./apiClient";
import { User } from "../../types/institutional";
import { useAuthStore } from "../state/authStore";

/**
 * Institutional Authentication Service
 * Standardized for the new backend DTOs.
 */
export const authService = {
  login: async (username: string, password?: string): Promise<User> => {
    const response = await apiClient.post("/users/login", {
      username,
      password,
    });

    // The session cookie is set; this asks who it belongs to.
    const user = { ...(response as User), ...(await authService.me()) };
    useAuthStore.getState().setAuth(user);

    // The dashboard still reads these.
    localStorage.setItem("username", user.username);
    localStorage.setItem("user_data", JSON.stringify(user));

    return user;
  },

  me: async (): Promise<User> => (await apiClient.get("/auth/me")) as User,

  /** Reloads roles and the session token, or signs out if the session is gone. */
  refresh: async (): Promise<void> => {
    const user = await authService.me();
    useAuthStore.getState().setAuth(user);
  },

  logout: async (): Promise<void> => {
    try {
      await apiClient.post("/auth/logout", {});
    } finally {
      useAuthStore.getState().logout();
    }
  },

  getCurrentUser: async (username: string): Promise<User> => {
    const response = await apiClient.get(`/users/${username}`);
    return response as User;
  },
};
