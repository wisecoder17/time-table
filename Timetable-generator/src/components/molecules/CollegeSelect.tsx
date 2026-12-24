import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { collegeService, College } from "../../services/api/collegeService";

interface CollegeSelectProps {
  value?: number;
  onChange: (collegeId: number | undefined) => void;
}

/** College picker fed by the colleges stored in the database. */
export default function CollegeSelect({ value, onChange }: CollegeSelectProps) {
  const [colleges, setColleges] = useState<College[]>([]);

  useEffect(() => {
    collegeService
      .getAll()
      .then(setColleges)
      .catch(() => toast.error("Failed to load colleges"));
  }, []);

  return (
    <div className="space-y-2">
      <label
        htmlFor="college-select"
        className="block text-[10px] font-black uppercase tracking-widest text-institutional-muted"
      >
        College
      </label>
      <select
        id="college-select"
        className="w-full px-4 py-2.5 bg-page border border-brick/10 rounded-institutional text-sm font-bold text-institutional-primary"
        value={value ?? ""}
        onChange={(e) => onChange(Number(e.target.value) || undefined)}
      >
        <option value="">Select college</option>
        {colleges.map((college) => (
          <option key={college.id} value={college.id}>
            {college.name}
          </option>
        ))}
      </select>
    </div>
  );
}
