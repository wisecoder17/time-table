import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import RunStatus from "./RunStatus";
import { apiClient } from "../../services/api/apiClient";
import { useAuthStore } from "../../services/state/authStore";

// Jest 27 cannot load react-router 7.
jest.mock(
  "react-router-dom",
  () => ({ Link: ({ children }: any) => <a href="/">{children}</a>, useParams: () => ({ id: "3" }) }),
  { virtual: true },
);

const as = (roleCode: string) => useAuthStore.setState({ user: { username: "a", roleCode } } as any);
const run = (status: string) => ({
  id: 4, status, requestedBy: "officer", createdAt: "2030-01-01T10:00:00Z",
  startedAt: null, finishedAt: null, message: null,
});

afterEach(() => jest.restoreAllMocks());

it("lets the officer cancel a waiting run", async () => {
  as("EO");
  jest.spyOn(apiClient, "get")
    .mockResolvedValueOnce([run("queued")] as any)
    .mockResolvedValueOnce([run("cancelled")] as any);
  const post = jest.spyOn(apiClient, "post").mockResolvedValue({} as any);
  jest.spyOn(window, "confirm").mockReturnValue(true);
  render(<RunStatus />);

  fireEvent.click(await screen.findByRole("button", { name: "Cancel run" }));

  await waitFor(() => expect(post).toHaveBeenCalledWith("/runs/4/cancel", {}));
  expect(await screen.findByText("Run 4: Cancelled")).toBeTruthy();
});

it("shows an administrator the run without a cancel control", async () => {
  as("AD");
  jest.spyOn(apiClient, "get").mockResolvedValue([run("running")] as any);
  render(<RunStatus />);

  expect(await screen.findByText("Run 4: Running")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull();
});
