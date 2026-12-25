import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import RegistrationsPage from "./RegistrationsPage";
import { apiClient } from "../services/api/apiClient";

const answers: Record<string, unknown> = {
  "/registration/get": [
    { id: 1, studentId: "2020/1", courseId: "CSC101", session: "2023/2024", semester: 2 },
    { id: 2, studentId: "2020/2", courseId: "MTH101", session: "2023/2024", semester: 2 },
  ],
  "/student/get": [
    { id: "2020/1", fullName: "Ada Obi" },
    { id: "2020/2", fullName: "Bola Ade" },
  ],
  "/course/get": [
    { code: "CSC101", title: "Computing" },
    { code: "MTH101", title: "Algebra" },
  ],
};

beforeEach(() => {
  jest.spyOn(apiClient, "get").mockImplementation(async (url: string) => answers[url] as any);
});
afterEach(() => jest.restoreAllMocks());

it("names the student and course, and narrows by either", async () => {
  render(<RegistrationsPage />);

  expect(await screen.findByText("Ada Obi")).toBeTruthy();
  expect(screen.getByText("Algebra")).toBeTruthy();

  fireEvent.change(screen.getByLabelText("Search by student or course"), { target: { value: "algebra" } });
  expect(screen.queryByText("Ada Obi")).toBeNull();
  expect(screen.getByText("Bola Ade")).toBeTruthy();
});
