// What the screens offer. The API enforces the same rules; this only hides.
import { User } from "../types/institutional";

export const hasRole = (user: User | null | undefined, ...codes: string[]) =>
  (user?.roles ?? [user?.roleCode]).some((code) => !!code && codes.includes(code));
