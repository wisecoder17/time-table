import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import StructurePage from "./StructurePage";
import { apiClient } from "../services/api/apiClient";
import { useAuthStore } from "../services/state/authStore";

const answers: Record<string, unknown> = {
  "/college/get": [{ id: 1, code: "COLA", name: "College A", type: 1, state: "Ogun" }],
  "/department/get": [{ id: 2, code: "CSC", name: "Computing", centreId: 1 }],
  "/program/get": [
    { id: 3, code: "BCS", name: "BSc Computing", departmentId: 2, duration: 4, totalRequiredUnits: 120 },
  ],
};

const as = (roleCode: string) =>
  useAuthStore.setState({ user: { username: "a", roleCode } } as any);

beforeEach(() => {
  jest.spyOn(apiClient, "get").mockImplementation(async (url: string) => answers[url] as any);
});
afterEach(() => jest.restoreAllMocks());

it("adds a department under the chosen college", async () => {
  as("AD");
  const post = jest.spyOn(apiClient, "post").mockResolvedValue("ok");
  render(<StructurePage />);

  fireEvent.click(screen.getByRole("button", { name: "Departments" }));
  await screen.findByRole("option", { name: "College A" });
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Physics" } });
  fireEvent.change(screen.getByLabelText("College"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Add department" }));

  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/department/post", { code: null, name: "Physics", centre: { id: 1 } }),
  );
});

it("keeps a programme's other fields when one is changed", async () => {
  as("AD");
  const put = jest.spyOn(apiClient, "put").mockResolvedValue({});
  render(<StructurePage />);

  fireEvent.click(screen.getByRole("button", { name: "Programmes" }));
  fireEvent.click(await screen.findByRole("button", { name: "Edit BSc Computing" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "BSc Computer Science" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      "/program/update/3",
      expect.objectContaining({
        name: "BSc Computer Science",
        code: "BCS",
        department: { id: 2 },
        duration: 4,
        totalRequiredUnits: 120,
      }),
    ),
  );
});

it("says what a delete takes with it, and waits for a yes", async () => {
  as("AD");
  const remove = jest.spyOn(apiClient, "delete").mockResolvedValue("ok");
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  render(<StructurePage />);

  fireEvent.click(await screen.findByRole("button", { name: "Delete College A" }));

  expect(confirm.mock.calls[0][0]).toContain("venues are deleted with it");
  expect(remove).not.toHaveBeenCalled();
});

it("shows the exam officer the records and no way to change them", async () => {
  as("EO");
  render(<StructurePage />);

  await screen.findByText("College A");
  expect(screen.queryByRole("button", { name: /^(Edit|Delete|Add)/ })).toBeNull();
});
