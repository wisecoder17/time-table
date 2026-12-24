import { apiClient } from "./apiClient";
import { staffService } from "./staffService";
import { venueService } from "./venueService";

afterEach(() => jest.restoreAllMocks());

it("sends a venue the backend model accepts", async () => {
  const post = jest.spyOn(apiClient, "post").mockResolvedValue("ok");
  await venueService.create({ venueCode: "HA1", inUse: true, centreId: 2 });
  expect(post).toHaveBeenCalledWith(
    "/venue/post",
    expect.objectContaining({ inUse: 1, centre: { id: 2 } }),
  );
});

it("sends every column staffmc requires", async () => {
  const post = jest.spyOn(apiClient, "post").mockResolvedValue("ok");
  await staffService.create({
    staffId: "BUT/9",
    title: "Dr.",
    surname: "Okubanji",
    firstname: "Charles",
    middlename: "Uzoma",
    collegeId: 1,
    statusId: 1,
  });
  expect(post).toHaveBeenCalledWith("/staff/post", {
    staffId: "BUT/9",
    title: "Dr.",
    surname: "Okubanji",
    firstname: "Charles",
    middlename: "Uzoma",
    shortName: "Okubanji C.U.",
    statusId: 1,
    inUse: 1,
    dutyCount: 0,
    college: { id: 1 },
  });
});
