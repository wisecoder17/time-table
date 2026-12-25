import { useEffect, useState } from "react";
import { apiClient } from "../services/api/apiClient";

export interface DataLock {
  locked: boolean;
  changedBy: string | null;
  changedAt: string | null;
}

/** Whether college reps may still edit. The server refuses them; this only hides. */
export const useDataLock = () => {
  const [lock, setLock] = useState<DataLock | null>(null);
  useEffect(() => {
    apiClient
      .get("/data-lock")
      .then((state) => setLock(state as DataLock))
      .catch(() => {});
  }, []);

  const change = async (locked: boolean) => setLock((await apiClient.post("/data-lock", { locked })) as DataLock);

  return { lock, locked: lock?.locked === true, change };
};
