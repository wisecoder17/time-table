import { apiClient } from "./apiClient";

/**
 * Field names are the backend's (model/Examtab.java). There is no column for the
 * exam level limit, so it is not sent.
 */
export interface ExamSettingsPayload {
  schedulePolicy: number;
  maxExaml: number;
  minExaml: number;
}

export type StoredExamSettings = { id: number } & {
  [K in keyof ExamSettingsPayload]: number | null;
};

export const examSettingsService = {
  getLatest: async (): Promise<StoredExamSettings | null> => {
    const all: StoredExamSettings[] = (await apiClient.get("/examtab/get")) || [];
    return all.reduce<StoredExamSettings | null>(
      (latest, row) => (!latest || row.id > latest.id ? row : latest),
      null,
    );
  },

  create: async (data: ExamSettingsPayload): Promise<void> => {
    await apiClient.post("/examtab/post", data);
  },
};
