import { apiClient } from "./apiClient";
import { examSettingsService } from "./examSettingsService";
import { outputSettingsService } from "./outputSettingsService";

/** JSON names the Java models accept (OutputSettings.java, Examtab.java). */
const JAVA_OUTPUT = [
  "invigilatorRatio",
  "invigilatorSpecialRatio",
  "venueAlg",
  "venueAlgOrder",
  "mixExams",
  "moreSpace",
  "leFullyInV",
  "useHalfVenue",
  "selectStaffRandom",
  "useStaffIds",
  "updateStaffDuty",
  "skipWeek",
  "genSittingArr",
  "saveFile",
  "saveToDb",
];

afterEach(() => jest.restoreAllMocks());

it("reads output settings from the body and leaves unset columns out", async () => {
  const stored = Object.fromEntries(JAVA_OUTPUT.map((name) => [name, 1]));
  jest
    .spyOn(apiClient, "get")
    .mockResolvedValue({ ...stored, id: 3, skipWeek: null });
  const read = await outputSettingsService.get();
  const { skipWeek, ...expected } = stored;
  expect(read).toEqual({ ...expected, id: 3 });
});

it("sends exam settings under the Java names", async () => {
  const post = jest.spyOn(apiClient, "post").mockResolvedValue("ok");
  await examSettingsService.create({
    schedulePolicy: 1,
    maxExaml: 3,
    minExaml: 1,
  });
  expect(post).toHaveBeenCalledWith("/examtab/post", {
    schedulePolicy: 1,
    maxExaml: 3,
    minExaml: 1,
  });
});

it("takes the newest exam settings row", async () => {
  jest.spyOn(apiClient, "get").mockResolvedValue([{ id: 2 }, { id: 5 }, { id: 4 }]);
  expect(await examSettingsService.getLatest()).toEqual({ id: 5 });
});
