import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import InstitutionalConstraintsSection from "./InstitutionalConstraintsSection";

const stored = {
  examWAftE: "CHM102,PHY102;CSC202,MTH201",
  examWCoinE: "MTH101,PHY101",
  examExcE: "BIO102,CHM102",
  frontLE: "CSC202;CHM102",
  staffOmit: "BUT/1",
};

const removeOneStaffAndSave = async (onSaveAll: jest.Mock) => {
  fireEvent.click(screen.getByRole("button", { name: /invigilator/i }));
  fireEvent.click(screen.getByRole("button", { name: "✕" }));
  fireEvent.click(screen.getByRole("button", { name: /^confirm/i }));
  fireEvent.click(screen.getByRole("button", { name: /archive snapshot/i }));
  const confirms = await screen.findAllByRole("button", { name: /^confirm/i });
  fireEvent.click(confirms[confirms.length - 1]);
  await waitFor(() => expect(onSaveAll).toHaveBeenCalled());
  return onSaveAll.mock.calls[0][0];
};

// Rendering this screen is slow on a loaded machine.
jest.setTimeout(30000);

it("saving after an unrelated change leaves the other rules as stored", async () => {
  const onSaveAll = jest.fn().mockResolvedValue(undefined);
  render(
    <InstitutionalConstraintsSection
      initialConstraints={stored}
      onSaveAll={onSaveAll}
      loaded
    />,
  );
  const saved = await removeOneStaffAndSave(onSaveAll);
  expect(saved).toMatchObject({ ...stored, staffOmit: "" });
});

it("cannot save while the stored rules are not loaded", () => {
  render(<InstitutionalConstraintsSection onSaveAll={jest.fn()} />);
  expect(
    screen.getByRole("button", { name: /archive snapshot/i }),
  ).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent(/saving is off/i);
});
