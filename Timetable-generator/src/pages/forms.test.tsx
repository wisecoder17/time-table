import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { apiClient } from "../services/api/apiClient";
import { useAuthStore } from "../services/state/authStore";
import SettingsPage from "./SettingsPage";
import VenueList from "../VenueList";
import StaffList from "../StaffList";

jest.mock("../components/CalendarPeriodSelector/CalendarGrid", () => ({
  CalendarGrid: () => null,
}));
jest.mock("react-router-dom", () => ({}), { virtual: true });
jest.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: any) => children,
  motion: { div: ({ initial, animate, exit, ...props }: any) => <div {...props} /> },
}));
jest.setTimeout(30000);

const emptyOutputRow = {
  id: 9,
  invigilatorRatio: null,
  mixExams: null,
  saveToDb: null,
};

let answers: Record<string, unknown>;
let post: jest.SpyInstance;

beforeEach(() => {
  useAuthStore.setState({ user: { username: "a", roleCode: "AD", roles: ["AD", "EO"] } } as any);
  answers = {
    "/college/get": [{ id: 2, name: "College of Science" }],
    "/venue/get": [],
    "/staff/get": [],
    "/examtab/get": [],
  };
  jest
    .spyOn(apiClient, "get")
    .mockImplementation(async (url: string) => (answers[url] ?? null) as any);
  post = jest.spyOn(apiClient, "post").mockResolvedValue("ok");
});
afterEach(() => jest.restoreAllMocks());

const type = (input: Element, value: string) =>
  fireEvent.change(input, { target: { value } });

const fill = (container: HTMLElement, values: Record<string, string>) =>
  Object.entries(values).forEach(([name, value]) =>
    type(container.querySelector(`input[name="${name}"]`)!, value),
  );

const chooseCollege = async () => {
  await screen.findByRole("option", { name: "College of Science" });
  type(screen.getByLabelText("College"), "2");
};

it("venue form posts the college and a numeric inUse", async () => {
  const { container } = render(<VenueList />);
  await chooseCollege();
  fill(container, { venueCode: "HA1", name: "Hall A", capacity: "90" });
  fireEvent.click(screen.getByRole("button", { name: /commit asset/i }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      "/venue/post",
      expect.objectContaining({
        venueCode: "HA1",
        capacity: 90,
        inUse: 1,
        centre: { id: 2 },
      }),
    ),
  );
});

it("staff form posts the college, title and short name", async () => {
  const { container } = render(<StaffList />);
  await chooseCollege();
  fill(container, {
    title: "Dr.",
    surname: "Okubanji",
    firstname: "Charles",
    staffId: "BUT/9",
  });
  fireEvent.click(screen.getByRole("button", { name: /faculty ledger/i }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      "/staff/post",
      expect.objectContaining({
        title: "Dr.",
        shortName: "Okubanji C.",
        college: { id: 2 },
      }),
    ),
  );
});

const openTab = async (name: RegExp) => {
  render(<SettingsPage />);
  fireEvent.click(screen.getByRole("button", { name }));
};

it("output tab can replace a stored row of nulls, under all 15 Java names", async () => {
  answers["/output/get"] = emptyOutputRow;
  await openTab(/output settings/i);
  const commit = await screen.findByRole("button", { name: /commit output/i });
  await waitFor(() => expect(commit).toBeEnabled());
  fireEvent.click(screen.getByRole("checkbox", { name: /mix exams/i }));
  fireEvent.click(commit);
  await waitFor(() => expect(post).toHaveBeenCalled());
  const [url, body] = post.mock.calls[0];
  expect(url).toBe("/output/save");
  expect(Object.keys(body).sort()).toEqual(
    [
      "id",
      "genSittingArr",
      "invigilatorRatio",
      "invigilatorSpecialRatio",
      "leFullyInV",
      "mixExams",
      "moreSpace",
      "saveFile",
      "saveToDb",
      "selectStaffRandom",
      "skipWeek",
      "updateStaffDuty",
      "useHalfVenue",
      "useStaffIds",
      "venueAlg",
      "venueAlgOrder",
    ].sort(),
  );
  expect(body.mixExams).toBe(0);
});

it("examination tab posts the three values under the Java names", async () => {
  await openTab(/examination settings/i);
  const numbers = await screen.findAllByRole("spinbutton");
  type(screen.getByRole("textbox"), "2");
  type(numbers[0], "7");
  type(numbers[1], "3");
  fireEvent.click(screen.getByRole("button", { name: /authorize/i }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/examtab/post", {
      schedulePolicy: 2,
      maxExaml: 7,
      minExaml: 3,
    }),
  );
});
