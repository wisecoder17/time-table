import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import TimetableResultPage from "./TimetableResultPage";
import { apiClient } from "../services/api/apiClient";
import { timetableCsv } from "../utils/timetableCsv";

// Jest 27 cannot load react-router 7.
jest.mock(
  "react-router-dom",
  () => ({ Link: ({ children }: any) => <a href="/">{children}</a>, useParams: () => ({ id: "3" }) }),
  { virtual: true },
);

const period = { period: 0, date: "2030-02-04", week: 1, periodOfDay: 1, outsideDates: false };
const entry = (course: string) => ({ period: 0, course, title: null, venue: "V1", venueName: null, students: null });

afterEach(() => jest.restoreAllMocks());

it("lays the entries on the calendar and filters them", async () => {
  jest.spyOn(apiClient, "get").mockResolvedValue({
    run: { id: 3, status: "done", message: "Made up." }, periods: [period], entries: [entry("ABC101"), entry("XYZ202")],
  } as any);
  render(<TimetableResultPage />);

  expect(await screen.findByText("ABC101")).toBeTruthy();
  expect(screen.getByRole("note").textContent).toBe("Made up.");

  fireEvent.change(screen.getByLabelText("Find a course or venue"), { target: { value: "xyz" } });

  expect(screen.queryByText("ABC101")).toBeNull();
  expect(screen.getByText("XYZ202")).toBeTruthy();
});

it("writes a CSV a spreadsheet cannot run", () => {
  const csv = timetableCsv([period], [{ ...entry("ABC101"), title: '=HYPERLINK("x")' }]);

  expect(csv.split("\r\n")[1]).toBe('"2030-02-04","1","ABC101","\'=HYPERLINK(""x"")","V1","",""');
});
