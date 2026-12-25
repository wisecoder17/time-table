/**
 * Save-then-read against a running backend. It WRITES rows, so it is skipped
 * unless LIVE_SAVE_TEST=1. Never point the backend at the live examtt3 database.
 *
 * 1. Copy the MySQL data directory and serve the copy on port 3307.
 * 2. Run Database/audit_event.sql and Database/access.sql on the copy, then start
 *    Backend/server with DB_PORT=3307 and DB_NAME=examtt3 on port 8080.
 * 3. LIVE_SAVE_TEST=1 LIVE_USERNAME=... LIVE_PASSWORD=... npm run test:live
 */
import { authService } from "../services/api/authService";
import { constraintService } from "../services/api/constraintService";
import { examSettingsService } from "../services/api/examSettingsService";
import { outputSettingsService } from "../services/api/outputSettingsService";
import { staffService } from "../services/api/staffService";
import { venueService } from "../services/api/venueService";
import { SEEDED_RULES } from "../utils/constraintFixtures";
import { parseRules, serializeRules } from "../utils/constraintFormat";

const live = process.env.LIVE_SAVE_TEST === "1" ? describe : describe.skip;
const run = Date.now().toString().slice(-6);

live("save then read against the backend", () => {
  jest.setTimeout(60000);
  // LIVE_USERNAME needs the administrator and exam officer roles.
  beforeAll(async () => {
    await authService.login(process.env.LIVE_USERNAME!, process.env.LIVE_PASSWORD!);
  });

  it("keeps all 12 rule types", async () => {
    await constraintService.saveAll({
      ...serializeRules(parseRules(SEEDED_RULES)),
      name: `live-${run}`,
    });
    expect(await constraintService.loadLatest()).toMatchObject(SEEDED_RULES);
  });

  it("keeps output settings", async () => {
    const changed = {
      ...(await outputSettingsService.get()),
      invigilatorRatio: 41,
      mixExams: 0,
      saveToDb: 0,
    };
    await outputSettingsService.save(changed);
    const { id, createdAt, ...after } = (await outputSettingsService.get())!;
    const { id: oldId, createdAt: oldDate, ...expected } = changed;
    expect(after).toEqual(expected);
  });

  it("keeps examination settings", async () => {
    const values = { schedulePolicy: 2, maxExaml: 7, minExaml: 3 };
    await examSettingsService.create(values);
    expect(await examSettingsService.getLatest()).toMatchObject(values);
  });

  it("creates and edits a venue", async () => {
    const venueCode = `L${run}`;
    await venueService.create({
      venueCode,
      name: "Live check",
      capacity: 50,
      actualCapacity: 40,
      type: 1,
      preference: 1,
      inUse: true,
      centreId: 1,
    });
    const made = (await venueService.getAll()).find(
      (v) => v.venueCode === venueCode,
    )!;
    expect(made).toMatchObject({ capacity: 50, centreId: 1, inUse: 1 });
    await venueService.update(made.id, { ...made, inUse: false });
    const after = (await venueService.getAll()).find((v) => v.id === made.id)!;
    expect(after.inUse).toBe(0);
  });

  it("creates a staff member", async () => {
    const staffId = `L/${run}`;
    await staffService.create({
      staffId,
      title: "Dr.",
      surname: "Check",
      firstname: "Live",
      middlename: "",
      statusId: 1,
      collegeId: 1,
    });
    const made = (await staffService.getAll()).find((s) => s.staffId === staffId);
    expect(made).toMatchObject({ collegeId: 1, surname: "Check" });
  });
});
