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

// Jest here cannot resolve the router package; the page only needs a link.
jest.mock(
  "react-router-dom",
  () => ({
    Link: ({ children }: any) => <a href="/password">{children}</a>,
    useNavigate: () => () => {},
  }),
  { virtual: true },
);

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

it("resets another account's password", async () => {
  as("AD");
  const put = jest.spyOn(apiClient, "put").mockResolvedValue(null);
  render(<AccountsPage />);

  fireEvent.click(await screen.findByRole("button", { name: "Reset" }));
  fireEvent.change(screen.getByLabelText("New password for rep one"), {
    target: { value: "another-pass-1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/users/rep%20one/password", { password: "another-pass-1" }),
  );
});

it("changes an account's college", async () => {
  as("AD");
  const put = jest.spyOn(apiClient, "put").mockResolvedValue(null);
  render(<AccountsPage />);

  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/users/rep%20one", expect.objectContaining({ college: { id: 1 } })),
  );
});

it("disables an account only once confirmed", async () => {
  as("AD");
  const put = jest.spyOn(apiClient, "put").mockResolvedValue(null);
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  render(<AccountsPage />);

  const disable = await screen.findByRole("button", { name: "Disable" });
  fireEvent.click(disable);
  expect(put).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  fireEvent.click(disable);
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/users/rep%20one/status", { disabled: true }),
  );
});

it("sends nothing for someone who is not an administrator", () => {
  as("CR");
  render(<AccountsPage />);
  expect(screen.getByText("You don't have access to this page")).toBeTruthy();
  expect(apiClient.get).not.toHaveBeenCalled();
});
