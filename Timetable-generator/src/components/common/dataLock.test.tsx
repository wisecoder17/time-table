import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import DataLockPanel from "./DataLockPanel";
import { apiClient } from "../../services/api/apiClient";
import { useAuthStore } from "../../services/state/authStore";

const as = (roleCode: string) => useAuthStore.setState({ user: { username: "a", roleCode } } as any);

beforeEach(() => {
  jest.spyOn(apiClient, "get").mockResolvedValue({ locked: false, changedBy: null, changedAt: null } as any);
});
afterEach(() => jest.restoreAllMocks());

it("locks after the officer confirms", async () => {
  as("EO");
  jest.spyOn(window, "confirm").mockReturnValue(true);
  const post = jest.spyOn(apiClient, "post").mockResolvedValue({ locked: true, changedBy: "a", changedAt: "2030-01-01" });
  render(<DataLockPanel />);

  fireEvent.click(await screen.findByRole("button", { name: "Lock" }));

  await waitFor(() => expect(post).toHaveBeenCalledWith("/data-lock", { locked: true }));
  expect(await screen.findByText("College data: locked")).toBeTruthy();
});

it("shows a rep the state without a control", async () => {
  as("CR");
  render(<DataLockPanel />);

  expect(await screen.findByText("College data: open")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});
