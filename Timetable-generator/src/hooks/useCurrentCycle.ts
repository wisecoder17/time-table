import { useEffect, useState } from "react";
import { generalSettingsService } from "../services/api/generalSettingsService";

const SEMESTERS: Record<number, string> = { 1: "Harmattan (1st)", 2: "Rain (2nd)" };

/** The session and semester of the latest saved general settings. */
export const useCurrentCycle = () => {
  const [cycle, setCycle] = useState({ session: "Not set", semester: "Not set" });

  useEffect(() => {
    let current = true;
    generalSettingsService
      .get()
      .then((settings) => {
        if (!current) return;
        setCycle({
          session: settings?.session || "Not set",
          semester: SEMESTERS[settings?.semester] ?? "Not set",
        });
      })
      .catch(() => current && setCycle({ session: "Unavailable", semester: "Unavailable" }));
    return () => {
      current = false;
    };
  }, []);

  return cycle;
};
