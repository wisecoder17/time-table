import { apiClient } from "./apiClient";

/** Field names are the backend's (model/OutputSettings.java). */
export interface OutputSettings {
  id?: number;
  invigilatorRatio: number;
  invigilatorSpecialRatio: number;
  venueAlg: number;
  venueAlgOrder: number;
  mixExams: number;
  moreSpace: number;
  leFullyInV: number;
  useHalfVenue: number;
  selectStaffRandom: number;
  useStaffIds: number;
  updateStaffDuty: number;
  skipWeek: number;
  genSittingArr: number;
  saveFile: number;
  saveToDb: number;
  createdAt?: string;
}

export const OUTPUT_FIELDS = [
  "invigilatorRatio",
  "invigilatorSpecialRatio",
  "venueAlg",
  "venueAlgOrder",
  "mixExams",
  "moreSpace",
  "leFullyInV",
  "useHalfVenue",
  "selectStaffRandom",
  "useStaffIds",
  "updateStaffDuty",
  "skipWeek",
  "genSittingArr",
  "saveFile",
  "saveToDb",
] as const;

export const outputSettingsService = {
  // Unset columns are left out so they do not overwrite the form's defaults.
  get: async (): Promise<Partial<OutputSettings> | null> => {
    const stored = await apiClient.get("/output/get");
    if (!stored) return null;
    return Object.fromEntries(
      Object.entries(stored).filter(([, value]) => value !== null),
    );
  },

  // The backend answers with a plain message, so callers re-read after saving.
  save: async (payload: Partial<OutputSettings>): Promise<void> => {
    await apiClient.post("/output/save", payload);
  },
};
