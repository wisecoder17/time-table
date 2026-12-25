import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import RequestsPage from "./RequestsPage";
import SuggestForm from "../components/requests/SuggestForm";
import { apiClient } from "../services/api/apiClient";
import { useAuthStore } from "../services/state/authStore";

// The router's package layout is not one this test runner can resolve.
jest.mock("react-router-dom", () => ({ Link: ({ children }: any) => <a href="/">{children}</a> }), { virtual: true });

const change = {
  id: 4, type: "change", category: null, kind: "course", action: "change",
  records: [{ key: "CSC101", label: "CSC101 Computing" }],
  before: { title: "Computing" }, proposed: { title: "Computer Science" },
  reason: "Renamed by the department", status: "open", requestedBy: "lect", createdAt: "2030-01-01 00:00:00",
  decidedBy: null, decidedAt: null, note: null, mine: false,
};

const as = (roleCode: string) => useAuthStore.setState({ user: { username: "a", roleCode } } as any);
const show = () => render(<RequestsPage />);

beforeEach(() => {
  jest.spyOn(apiClient, "get").mockResolvedValue([change] as any);
});
afterEach(() => jest.restoreAllMocks());

it("shows what was and what is proposed, and accepts it", async () => {
  as("EO");
  const post = jest.spyOn(apiClient, "post").mockResolvedValue({});
  show();

  expect(await screen.findByText("Computer Science")).toBeTruthy();
  expect(screen.getByText("Computing")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Accept" }));

  await waitFor(() => expect(post).toHaveBeenCalledWith("/requests/4/accept", { note: "" }));
});

it("offers a requester no way to decide", async () => {
  as("ST");
  show();

  await screen.findByText("Computer Science");
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  expect(screen.queryByRole("button", { name: "New venue request" })).toBeNull();
});

it("sends only the field that was edited", async () => {
  as("ST");
  const post = jest.spyOn(apiClient, "post").mockResolvedValue({});
  const course = { id: "CSC101", code: "CSC101", title: "Computing", unit: 3, semester: 1, enrollmentCount: 40 };
  render(<SuggestForm kind="course" record={course} onClose={() => {}} />);

  expect((screen.getByLabelText("Course code") as HTMLInputElement).readOnly).toBe(true);
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Computer Science" } });
  fireEvent.change(screen.getByLabelText("Why?"), { target: { value: "Renamed" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/requests", {
      type: "change", kind: "course", action: "change", recordKey: "CSC101", reason: "Renamed",
      proposed: { title: "Computer Science" },
    }),
  );
});
