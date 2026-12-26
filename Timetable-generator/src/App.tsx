import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuthStore } from "./services/state/authStore";
import IdleWarning from "./components/common/IdleWarning";
import StructurePage from "./pages/StructurePage";
import RegistrationsPage from "./pages/RegistrationsPage";
import RequestsPage from "./pages/RequestsPage";
import AuditPage from "./pages/AuditPage";
import TimetableResultPage from "./pages/TimetableResultPage";
import { hasRole } from "./utils/roles";
import { NoAccess, NotFound } from "./pages/NoAccessPage";
import { authService } from "./services/api/authService";
import { ThemeProvider } from "./context/ThemeContext";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "react-toastify";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import StudentsPage from "./pages/StudentsPage";
import CoursesPage from "./pages/CoursesPage";
import StaffPage from "./pages/StaffPage";
import VenuesPage from "./pages/VenuesPage";
import TimetablePage from "./pages/TimetablePage";
import SettingsPage from "./pages/SettingsPage";
import AccountsPage from "./pages/AccountsPage";
import PasswordPage from "./pages/PasswordPage";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

// Components
import MainLayout from "./components/layout/MainLayout";

// Initialize Query Client with deterministic defaults
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false, // Institutional stability over aggressive updates
      retry: 1,
      staleTime: 1000 * 60 * 5, // 5 minutes cache for robust academic data
    },
  },
});

/**
 * Protected route wrapper
 */
function ProtectedRoute({ element }: { element: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  return isAuthenticated ? element : <Navigate to="/login" />;
}

/** A page for some roles only; anyone else is told they have no access. */
function RoleGate({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const user = useAuthStore((state) => state.user);
  return <>{hasRole(user, ...roles) ? children : <NoAccess />}</>;
}

/**
 * Main App component with routing and providers
 */
export default function App() {
  const { isAuthenticated } = useAuthStore();

  // Stored details can be stale: ask the API who this session belongs to.
  React.useEffect(() => {
    if (useAuthStore.getState().isAuthenticated) authService.refresh().catch(() => {});
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <IdleWarning />
      <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="colored"
      />
      <Routes>
        {/* Public Routes */}
        <Route
          path="/login"
          element={
            isAuthenticated ? <Navigate to="/dashboard" /> : <LoginPage />
          }
        />

        {/* Protected Routes */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <DashboardPage />
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/students"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO", "CR", "DR"]}>
                    <StudentsPage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/courses"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <CoursesPage />
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/staff"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <StaffPage />
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/venues"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <VenuesPage />
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/requests"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO", "CR", "DR", "ST"]}>
                    <RequestsPage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/registrations"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO", "CR", "DR"]}>
                    <RegistrationsPage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/structure"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO"]}>
                    <StructurePage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/timetable"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO"]}>
                    <TimetablePage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/settings"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO"]}>
                    <SettingsPage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/runs/:id"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO"]}>
                    <TimetableResultPage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/audit"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <RoleGate roles={["AD", "EO"]}>
                    <AuditPage />
                  </RoleGate>
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/password"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <PasswordPage />
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="/accounts"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <AccountsPage />
                </MainLayout>
              }
            />
          }
        />

        <Route
          path="*"
          element={
            <ProtectedRoute
              element={
                <MainLayout>
                  <NotFound />
                </MainLayout>
              }
            />
          }
        />

        {/* Default redirect */}
        <Route
          path="/"
          element={<Navigate to={isAuthenticated ? "/dashboard" : "/login"} />}
        />
      </Routes>
    </QueryClientProvider>
  );
}
