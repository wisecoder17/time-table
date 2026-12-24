import {
  RULE_KINDS,
  RuleKey,
  parseRule,
  parseRules,
  serializeRule,
  serializeRules,
} from "./constraintFormat";

// One stored value per rule type, in the form seed_data_v3.sql uses.
const SEEDED: Record<RuleKey, string> = {
  periodIncE: "CHM102(0,1,2);CSC202(1,2,3)",
  periodExcE: "PHY102(3,4);MTH201(5,6)",
  venueIncE: "ELT(CHM102,CSC202)",
  venueExcE: "Rm1(PHY102)",
  periodIncV: "ELT(0,1,2)",
  periodExcV: "Rm3(4,5)",
  examWAftE: "CHM102,PHY102;CSC202,MTH201",
  examWCoinE: "MTH101,PHY101",
  examExcE: "BIO102,CHM102;ACC102,ACC112,ACC122",
  frontLE: "CSC202;CHM102",
  staffOmit: "BUT/1;BUT/2",
  staffPeriodExcl: "BUT/1(1,2);BUT/2(4,5)",
};

describe("scheduling rule strings", () => {
  it("covers all 12 rule types", () => {
    expect(Object.keys(RULE_KINDS)).toHaveLength(12);
    expect(Object.keys(SEEDED).sort()).toEqual(Object.keys(RULE_KINDS).sort());
  });

  it.each(Object.entries(SEEDED))("%s survives a save unchanged", (key, text) => {
    const entries = parseRule(key as RuleKey, text);
    expect(entries.some((entry) => entry.unreadable)).toBe(false);
    expect(serializeRule(key as RuleKey, entries)).toBe(text);
  });

  it("round-trips the whole record", () => {
    expect(serializeRules(parseRules(SEEDED))).toEqual(SEEDED);
  });

  it.each([
    ["examExcE", "(BIO102,CHM102); (ACC102,ACC112)", "BIO102,CHM102;ACC102,ACC112"],
    ["examWCoinE", "MTH101(PHY101)", "MTH101,PHY101"],
    ["examWAftE", "CHM101(PHY102)", "CHM101,PHY102"],
    ["periodIncE", "CHM102(0, 1); CSC202(2)", "CHM102(0,1);CSC202(2)"],
  ])("reads the older form of %s", (key, stored, written) => {
    expect(serializeRule(key as RuleKey, parseRule(key as RuleKey, stored))).toBe(written);
  });

  it.each([
    ["examExcE", "()"],
    ["periodIncE", "CHM102"],
    ["periodExcE", "CHM102(a,b)"],
    ["venueIncE", "ELT(CHM102"],
    ["examWCoinE", "CHM102,PHY102()"],
    ["examWAftE", "CHM101(PHY102,CSC202)"],
    ["examWAftE", "CHM101,PHY102,CSC202"],
  ])("keeps %s text it cannot convert: %s", (key, stored) => {
    const entries = parseRule(key as RuleKey, stored);
    expect(entries).toHaveLength(1);
    expect(serializeRule(key as RuleKey, entries)).toBe(stored);
  });

  it("writes one pair for each follower of an edited sequence", () => {
    expect(
      serializeRule("examWAftE", [{ courseCode: "A1", venues: ["B1", "C1"] }]),
    ).toBe("A1,B1;A1,C1");
  });
});
