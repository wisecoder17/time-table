import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import SignOffPanel from "./SignOffPanel";
import { apiClient } from "../../services/api/apiClient";
import { useAuthStore } from "../../services/state/authStore";

const as = (role: string) => useAuthStore.setState({ user: { username: "u", roleCode: role, roles: [role] } as any });
const college = { id: 4, code: "COLENV", name: "Environmental Sciences", signedBy: null, signedAt: null };
const data = (signedBy: string | null) => ({
  session: "2030/2031",
  semester: 1,
  colleges: [{ ...college, signedBy, signedAt: signedBy && "2030-01-02 10:00:00" }],
});

afterEach(() => jest.restoreAllMocks());

it("lets a rep confirm, after asking", async () => {
  as("CR");
  jest.spyOn(apiClient, "get").mockResolvedValue(data(null) as any);
  const post = jest.spyOn(apiClient, "post").mockResolvedValue(data("u") as any);
  jest.spyOn(window, "confirm").mockReturnValue(true);
  render(<SignOffPanel />);

  fireEvent.click(await screen.findByRole("button", { name: "Confirm our data" }));

  expect(await screen.findByText("confirmed by u on 2030-01-02", { exact: false })).toBeTruthy();
  expect(post).toHaveBeenCalledWith("/signoffs", {});
});

it("gives the officer the reset, not the confirmation", async () => {
  as("EO");
  jest.spyOn(apiClient, "get").mockResolvedValue(data("rep") as any);
  render(<SignOffPanel />);

  expect(await screen.findByRole("button", { name: "Reset COLENV" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Confirm our data" })).toBeNull();
});

it("asks nothing for a role it does not concern", () => {
  as("ST");
  const get = jest.spyOn(apiClient, "get");
  render(<SignOffPanel />);

  expect(get).not.toHaveBeenCalled();
});
