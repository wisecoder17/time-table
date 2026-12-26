import { useAuthStore } from "../state/authStore";

const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:8080";

/** When the server last heard from this browser; it signs out a quiet one. */
export const LAST_REQUEST = "lastRequestAt";

/** What the server said: most refusals are JSON, sign-in ones are plain text. */
const refusal = async (response: Response): Promise<{ message?: string }> => {
  const body = await response.text().catch(() => "");
  if (response.headers.get("content-type")?.startsWith("text/plain")) return { message: body };
  try {
    return JSON.parse(body);
  } catch {
    return {};
  }
};

/**
 * Institutional API Client
 * Automatically handles headers and actor scoping for the backend.
 */
export const apiClient = {
  fetch: async <T = any>(
    endpoint: string,
    options: RequestInit = {},
  ): Promise<T> => {
    const { user } = useAuthStore.getState();

    const headers = new Headers(options.headers);
    headers.set("Content-Type", "application/json");

    if (user?.csrfToken) headers.set("X-CSRF-Token", user.csrfToken);

    const config: RequestInit = {
      ...options,
      headers,
      credentials: "include", // the session cookie
    };

    const response = await fetch(`${BASE_URL}${endpoint}`, config);

    // The session has ended: clear the screen state so the sign-in page shows.
    if (response.status === 401 && endpoint !== "/users/login" && user) {
      useAuthStore.getState().logout();
    }
    if (response.status !== 401) localStorage.setItem(LAST_REQUEST, String(Date.now()));

    if (!response.ok) {
      const errorData = await refusal(response);
      console.error(
        `[API ERROR] ${options.method || "GET"} ${endpoint} -> ${response.status}:`,
        errorData,
      );
      throw new Error(errorData.message || "Something went wrong. Please try again.");
    }

    // Handle Blob/Raw responses if requested (e.g. for exports)
    if ((options as any).responseType === "blob") {
      return (await response.blob()) as unknown as T;
    }

    if ((options as any).responseType === "text") {
      return (await response.text()) as unknown as T;
    }

    // Handle empty responses (like 204 No Content or success messages)
    const contentType = response.headers.get("content-type");
    if (contentType && contentType.includes("application/json")) {
      return response.json() as Promise<T>;
    }

    return response.text() as unknown as T;
  },

  get: <T = any>(endpoint: string, options: RequestInit = {}): Promise<T> =>
    apiClient.fetch<T>(endpoint, { ...options, method: "GET" }),

  post: <T = any>(
    endpoint: string,
    body?: any,
    options: RequestInit = {},
  ): Promise<T> =>
    apiClient.fetch<T>(endpoint, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),

  put: <T = any>(
    endpoint: string,
    body?: any,
    options: RequestInit = {},
  ): Promise<T> =>
    apiClient.fetch<T>(endpoint, {
      ...options,
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T = any>(endpoint: string, options: RequestInit = {}): Promise<T> =>
    apiClient.fetch<T>(endpoint, { ...options, method: "DELETE" }),
};
