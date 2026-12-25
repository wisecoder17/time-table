import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { registrationService } from "../services/api/registrationService";
import { studentService } from "../services/api/studentService";
import { courseService } from "../services/api/courseService";

const PER_PAGE = 10;

interface Row {
  id: number;
  matricNo: string;
  student: string;
  code: string;
  title: string;
  session: string;
  semester: number;
}

/** Which students take which courses. The server returns only what this role may see. */
const RegistrationsPage: React.FC = () => {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    Promise.all([registrationService.getAll(), studentService.getAll(), courseService.getAll()])
      .then(([registrations, students, courses]) => {
        const names = new Map(students.map((s) => [String(s.id), s.fullName]));
        const titles = new Map(courses.map((c) => [c.code, c.title]));
        // The server names the student by matric number and the course by code.
        setRows(
          registrations.map((r) => ({
            id: r.id,
            matricNo: String(r.studentId),
            student: names.get(String(r.studentId)) ?? "",
            code: String(r.courseId),
            title: titles.get(String(r.courseId)) ?? "",
            session: r.session,
            semester: r.semester,
          })),
        );
      })
      .catch((error: any) => {
        setFailed(true);
        toast.error(error.message || "Could not load the registrations.");
      });
  }, []);

  const wanted = search.trim().toLowerCase();
  const found = (rows ?? []).filter((r) =>
    [r.matricNo, r.student, r.code, r.title].some((value) => value.toLowerCase().includes(wanted)),
  );
  const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const shown = found.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const cell = "px-4 py-3 text-sm text-institutional-primary";
  const step = "px-3 py-1.5 rounded-institutional border border-brick/10 text-brick disabled:opacity-40";

  return (
    <div className="pt-8 pb-12 space-y-6">
      <h1 className="text-3xl font-black text-institutional-primary tracking-tight">Course Registrations</h1>

      <div className="space-y-1 max-w-md">
        <label htmlFor="registration-search" className="block text-[10px] font-black uppercase tracking-widest text-institutional-muted">
          Search by student or course
        </label>
        <input
          id="registration-search"
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="w-full px-4 py-2.5 rounded-institutional border border-brick/10 bg-surface text-sm"
        />
      </div>

      {rows === null ? (
        <p role="status" className="text-sm text-institutional-muted">
          {failed ? "The registrations could not be loaded." : "Loading…"}
        </p>
      ) : (
        <div className="bg-surface rounded-institutional border border-brick/10 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-page/60">
              <tr>
                {["Matric No.", "Student", "Course", "Title", "Session", "Semester"].map((heading) => (
                  <th key={heading} scope="col" className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-institutional-muted">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-brick/5">
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className={cell}>{r.matricNo}</td>
                  <td className={cell}>{r.student}</td>
                  <td className={cell}>{r.code}</td>
                  <td className={cell}>{r.title}</td>
                  <td className={cell}>{r.session}</td>
                  <td className={cell}>{r.semester}</td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className={cell}>
                    {rows.length === 0 ? "No courses have been registered yet." : "Nothing matches that search."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {found.length > 0 && (
        <div className="flex items-center gap-3 text-xs font-bold text-institutional-secondary">
          <button type="button" className={step} disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {pages} · {found.length} {found.length === 1 ? "registration" : "registrations"}
          </span>
          <button type="button" className={step} disabled={page === pages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
};

export default RegistrationsPage;
