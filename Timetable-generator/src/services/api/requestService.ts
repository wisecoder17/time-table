import { apiClient } from "./apiClient";

export type Kind = "venue" | "course";

export interface ChangeRequest {
  id: number;
  type: "change" | "report";
  category: string | null;
  kind: Kind;
  action: "add" | "change" | null;
  records: { key: string | null; label: string }[];
  before: Record<string, string | number | null> | null;
  proposed: Record<string, string | number | null> | null;
  reason: string;
  status: "open" | "accepted" | "resolved" | "declined" | "withdrawn";
  requestedBy: string;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  mine: boolean;
}

export type Step = "accept" | "resolve" | "decline" | "withdraw";

/** Fired after a request is made or closed, so the menu count follows. */
export const REQUESTS_CHANGED = "requests-changed";
const changed = () => window.dispatchEvent(new Event(REQUESTS_CHANGED));

export const requestService = {
  getAll: async (): Promise<ChangeRequest[]> => (await apiClient.get("/requests")) as ChangeRequest[],

  create: async (body: object): Promise<void> => {
    await apiClient.post("/requests", body);
    changed();
  },

  close: async (id: number, step: Step, note: string): Promise<void> => {
    await apiClient.post(`/requests/${id}/${step}`, { note });
    changed();
  },
};

export const CATEGORIES: { value: string; label: string; least: number; kinds: Kind[] }[] = [
  { value: "wrong_code", label: "Wrong code", least: 1, kinds: ["course", "venue"] },
  { value: "clash", label: "Courses that clash", least: 2, kinds: ["course"] },
  { value: "slashed", label: "Slashed (combined) courses", least: 2, kinds: ["course"] },
  { value: "duplicate", label: "Duplicate or no longer offered", least: 1, kinds: ["course", "venue"] },
  { value: "other", label: "Something else", least: 0, kinds: ["course", "venue"] },
];

export const FIELD_LABELS: Record<string, string> = {
  code: "Course code",
  title: "Title",
  unit: "Units",
  semester: "Semester",
  enrollmentCount: "Enrolled",
  venueCode: "Venue code",
  name: "Name",
  capacity: "Capacity",
  actualCapacity: "Exam capacity",
  type: "Type",
  preference: "Preference",
  inUse: "In use",
};
