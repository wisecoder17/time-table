import { hasRole } from "../utils/roles";
import React, { useState, useCallback, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import {
  FiUsers,
  FiBookOpen,
  FiMapPin,
  FiActivity,
  FiArrowRight,
} from "react-icons/fi";
import { useCurrentCycle } from "../hooks/useCurrentCycle";
import { studentService } from "../services/api/studentService";
import { courseService } from "../services/api/courseService";
import { venueService } from "../services/api/venueService";
import { StatCard } from "../components/molecules/StatCard";
import DataLockPanel from "../components/common/DataLockPanel";
import SignOffPanel from "../components/common/SignOffPanel";

/**
 * Institutional Main Dashboard
 * Orchestrates the high-level overview of the academic registry and scheduling system.
 */
const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { session, semester } = useCurrentCycle();

  // Authentication guard
  useEffect(() => {
    // Check if we have a user object at all
    if (!user) {
      const storedUsername = localStorage.getItem("username");
      if (!storedUsername) {
        console.warn("[DASHBOARD] No authenticated user, redirecting to login");
        navigate("/login");
      }
    }
  }, [user, navigate]);

  // Live Stats State
  const [counts, setCounts] = useState({
    students: "...",
    courses: "...",
    venues: "...",
    status: "Synchronizing...",
    statusOk: true,
  });

  const fetchDashboardData = useCallback(async () => {
    try {
      const [students, courses, venues] = await Promise.all([
        // Lecturers have no access to student records.
        hasRole(user, "AD", "EO", "CR", "DR") ? studentService.getAll() : null,
        courseService.getAll(),
        hasRole(user, "AD", "EO", "CR") ? venueService.getAll() : null,
      ]);

      setCounts({
        students: students ? students.length.toLocaleString() : "—",
        courses: courses.length.toLocaleString(),
        venues: venues ? venues.length.toLocaleString() : "—",
        status: "Active",
        statusOk: true,
      });
    } catch (err) {
      console.error("Dashboard full sync failure:", err);
      setCounts((prev) => ({ ...prev, status: "Offline", statusOk: false }));
    }
  }, [user]);

  React.useEffect(() => {
    // User state monitoring
  }, [user]);

  React.useEffect(() => {
    // Once, not on a timer: that would keep an unattended sign-in open.
    fetchDashboardData();
  }, [fetchDashboardData]);

  const setup = hasRole(user, "AD", "EO");
  const stats = [
    {
      label: "Enrolled Students",
      value: counts.students,
      icon: <FiUsers />,
      hidden: !hasRole(user, "AD", "EO", "CR", "DR"),
    },
    {
      label: "Academic Courses",
      value: counts.courses,
      icon: <FiBookOpen />,
    },
    {
      label: "Venues",
      value: counts.venues,
      icon: <FiMapPin />,
      hidden: !hasRole(user, "AD", "EO", "CR"),
    },
    {
      label: "Registry Status",
      value: counts.status,
      icon: (
        <FiActivity
          className={
            counts.statusOk
              ? "text-status-success"
              : "text-status-error animate-pulse"
          }
        />
      ),
    },
  ].filter((stat) => !stat.hidden);

  return (
    <>
      {/* Unified Institutional Sticky Header */}
      <div className="sticky top-16 z-40 bg-page/95 backdrop-blur-md border-b border-brick/10 -mx-6 px-6 pt-8 pb-4 mb-8 flex flex-col md:flex-row justify-between items-start md:items-end gap-6 transition-all shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-6 h-[1px] bg-brick/30" />
            <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-brick">
              System Orchestration Hub
            </h2>
          </div>
          <h1 className="text-3xl font-black text-institutional-primary tracking-tight">
            Greetings,{" "}
            <span className="text-brick">
              {user?.username ||
                localStorage.getItem("username") ||
                "Authorized Admin"}
            </span>
          </h1>
          <p className="text-[11px] text-institutional-secondary font-medium tracking-tight opacity-70">
            Institutional Registry session for {user?.roleCode || "SYSTEM"}
          </p>
        </div>

        <div className="flex gap-4 p-2 bg-brick/5 rounded-institutional border border-brick/10 mb-1">
          <div className="text-right border-r border-brick/20 pr-4">
            <p className="text-[9px] font-black uppercase text-brick tracking-widest leading-none mb-1">
              Session
            </p>
            <p className="text-xs font-bold text-institutional-primary">
              {session}
            </p>
          </div>
          <div className="pl-2 pr-2">
            <p className="text-[9px] font-black uppercase text-brick tracking-widest leading-none mb-1">
              Semester
            </p>
            <p className="text-xs font-bold text-institutional-primary">
              {semester}
            </p>
          </div>
        </div>
      </div>

      <div className="animate-fadeIn space-y-8 pb-12">
        {/* KPI Stats Grid - Using Atomic Molecules */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {stats.map((stat, i) =>
            setup && stat.label === "Registry Status" ? (
              <Link
                to="/settings"
                key={i}
                className="block transition-transform hover:scale-[1.02]"
              >
                <StatCard
                  title={stat.label}
                  value={stat.value}
                  icon={stat.icon}
                />
              </Link>
            ) : (
              <StatCard
                key={i}
                title={stat.label}
                value={stat.value}
                icon={stat.icon}
              />
            ),
          )}
        </div>

        <DataLockPanel />

        <SignOffPanel />

        {/* Main Content Sections */}
        {setup && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Right: Quick Actions & Navigation */}
            <div className="lg:col-span-6 space-y-8">
              <div className="bg-brick p-8 rounded-institutional shadow-xl text-white relative overflow-hidden group hover:shadow-2xl transition-all hover:-translate-y-1">
                <div className="absolute bottom-0 right-0 w-48 h-48 bg-white/5 rounded-full -mb-24 -mr-24 group-hover:scale-110 transition-transform duration-700" />
                <div className="relative space-y-6">
                  <h3 className="text-xs font-black uppercase tracking-[0.3em] opacity-60">
                    Engine Hub
                  </h3>
                  <p className="text-lg font-bold leading-tight tracking-tight">
                    Access the core timetable generation kernel.
                  </p>
                  <Link
                    to="/timetable"
                    className="inline-flex items-center gap-3 px-6 py-3 bg-gold text-brick rounded font-black uppercase tracking-widest text-[10px] shadow-lg hover:bg-white transition-all"
                  >
                    Orchestration Core <FiArrowRight />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default DashboardPage;
