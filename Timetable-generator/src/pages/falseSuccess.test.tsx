import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "react-toastify";
import { apiClient } from "../services/api/apiClient";
import { useAuthStore } from "../services/state/authStore";
import { useInstitutionalStore } from "../services/state/institutionalStore";
import TimetablePage from "./TimetablePage";
import SettingsPage from "./SettingsPage";

jest.mock("../components/CalendarPeriodSelector/CalendarGrid", () => ({
  CalendarGrid: () => null,
}));
// Jest 27 cannot load react-router 7, and neither page routes.
jest.mock("react-router-dom", () => ({}), { virtual: true });

// Tab changes wait for an exit animation that never finishes in jsdom.
jest.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: any) => children,
  motion: { div: ({ initial, animate, exit, ...props }: any) => <div {...props} /> },
}));

// Rendering these pages is slow on a loaded machine.
jest.setTimeout(30000);

beforeEach(() => {
  useAuthStore.setState({ user: { username: "a", roleCode: "AD", roles: ["AD", "EO"] } } as any);
  jest.spyOn(apiClient, "get").mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

it("does not claim a timetable is being generated, and offers no export", async () => {
  useInstitutionalStore.setState({
    activeGS: { id: 1, session: "2025/2026", semester: 1 },
    selectedGsId: 1,
    selectedConstraintId: 1,
    selectedExclusionId: 1,
  });
  jest
    .spyOn(apiClient, "post")
    .mockResolvedValue({ status: "QUEUED", message: "" });
  const warn = jest.spyOn(toast, "warn");
  const success = jest.spyOn(toast, "success");
  render(<TimetablePage />);

  const start = screen.getByRole("button", { name: /initiate timetable/i });
  await waitFor(() => expect(start).toBeEnabled());
  fireEvent.click(start);

  await waitFor(() =>
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/no timetable is produced/i),
    ),
  );
  expect(success).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /export/i })).toBeNull();
});

it("cannot save optimization choices", async () => {
  render(<SettingsPage />);
  fireEvent.click(
    screen.getByRole("button", { name: /optimization settings/i }),
  );
  fireEvent.click(await screen.findByRole("checkbox", { name: /^tabu search/i }));
  expect(
    screen.getByRole("button", { name: /commit optimization/i }),
  ).toBeDisabled();
});

it("cannot save output defaults when the stored settings were not read", async () => {
  jest.spyOn(apiClient, "get").mockRejectedValue(new Error("down"));
  render(<SettingsPage />);
  fireEvent.click(screen.getByRole("button", { name: /output settings/i }));
  expect(
    await screen.findByRole("button", { name: /commit output/i }),
  ).toBeDisabled();
});
