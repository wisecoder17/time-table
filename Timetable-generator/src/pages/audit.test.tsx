import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AuditPage from "./AuditPage";
import { apiClient } from "../services/api/apiClient";

const event = (id: number, over: object = {}) => ({
  id, at: "2030-01-01T10:00:00.000Z", by: "officer", action: "update", type: "student", key: "M1",
  before: { fulLname: "Old Name", level: 100 }, after: { fulLname: "New Name", level: 100 },
  reason: null, outcome: "allowed", ...over,
});

afterEach(() => jest.restoreAllMocks());

it("shows only the fields that changed, and loads older entries", async () => {
  const get = jest.spyOn(apiClient, "get")
    .mockResolvedValueOnce({ events: [event(9)], more: true, types: ["student"] } as any)
    .mockResolvedValueOnce({
      events: [event(3, { action: "request", type: "POST /data-lock", outcome: "denied", before: null, after: null })],
      more: false, types: ["student"],
    } as any);
  render(<AuditPage />);

  expect(await screen.findByText("Changed Student M1")).toBeTruthy();
  expect(screen.getByText("Old Name")).toBeTruthy();
  expect(screen.queryByText("level")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Show older" }));

  expect(await screen.findByText("Refused: POST /data-lock")).toBeTruthy();
  expect(screen.getByText("Changed Student M1")).toBeTruthy();
  await waitFor(() => expect(get).toHaveBeenLastCalledWith("/audit?before=9"));
});
