import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { apiClient } from "../services/api/apiClient";
import { useAuthStore } from "../services/state/authStore";
import AccountsPage from "./AccountsPage";

const roles = [
  { id: 1, code: "AD", name: "ADMIN" },
  { id: 2, code: "CR", name: "COLLEGE_REP" },
  { id: 5, code: "EO", name: "EXAM_OFFICER" },
];
const account = {
  id: 9, username: "rep one", roleId: 2, roleCode: "CR", collegeId: 1,
  departmentId: null, staffId: null, email: null, extraRoles: [],
};

const as = (roleCode: string) =>
  useAuthStore.setState({ user: { username: "a", roleCode } } as any);

beforeEach(() => {
  jest.spyOn(apiClient, "get").mockImplementation(async (url: string) =>
    url === "/auth/accounts" ? { roles, accounts: [account] } : [],
  );
});
afterEach(() => jest.restoreAllMocks());

it("offers added roles only, never the account's main role", async () => {
  as("AD");
  const put = jest.spyOn(apiClient, "put").mockResolvedValue(null);
  render(<AccountsPage />);

  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);

  const officer = await screen.findByLabelText("rep one: Exam officer");
  expect(screen.queryByLabelText("rep one: College rep")).toBeNull();
  fireEvent.click(officer);
  expect(put).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  fireEvent.click(officer);

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/users/rep%20one/roles", { roles: ["EO"] }),
  );
});

it("sends nothing for someone who is not an administrator", () => {
  as("CR");
  render(<AccountsPage />);
  expect(screen.getByText("Only an administrator can manage accounts.")).toBeTruthy();
  expect(apiClient.get).not.toHaveBeenCalled();
});
