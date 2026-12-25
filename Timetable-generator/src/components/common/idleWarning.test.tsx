import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import IdleWarning from "./IdleWarning";
import { authService } from "../../services/api/authService";
import { useAuthStore } from "../../services/state/authStore";
import { LAST_REQUEST } from "../../services/api/apiClient";

const minutes = (n: number) => act(() => void jest.advanceTimersByTime(n * 60_000));

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.setItem(LAST_REQUEST, String(Date.now()));
  useAuthStore.setState({ isAuthenticated: true } as any);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("warns after 55 quiet minutes and stays signed in on request", async () => {
  const refresh = jest.spyOn(authService, "refresh").mockResolvedValue();
  render(<IdleWarning />);

  minutes(54);
  expect(screen.queryByRole("alertdialog")).toBeNull();
  minutes(2);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
  });

  expect(refresh).toHaveBeenCalled();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("signs out when nobody answers", () => {
  const logout = jest.spyOn(authService, "logout").mockResolvedValue();
  render(<IdleWarning />);

  minutes(60);

  expect(logout).toHaveBeenCalled();
});
