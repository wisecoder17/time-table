import React from "react";
import { render, screen } from "@testing-library/react";
import DataChecks from "./DataChecks";
import { apiClient } from "../../services/api/apiClient";

// Jest 27 cannot load react-router 7.
jest.mock("react-router-dom", () => ({ Link: ({ children }: any) => <a href="/">{children}</a> }), { virtual: true });

afterEach(() => jest.restoreAllMocks());

it("lists the gaps of the chosen settings", async () => {
  const get = jest.spyOn(apiClient, "get").mockResolvedValue({
    session: "2030/2031",
    semester: 1,
    gaps: [{ id: "no-venues", level: "blocker", message: "No venue is marked as in use.", page: "/venues", examples: [] }],
  } as any);

  render(<DataChecks settingsId={4} />);

  expect(await screen.findByText("Must fix:", { exact: false })).toBeTruthy();
  expect(screen.getByText("No venue is marked as in use.", { exact: false })).toBeTruthy();
  expect(get).toHaveBeenCalledWith("/checks?settingsId=4");
});
