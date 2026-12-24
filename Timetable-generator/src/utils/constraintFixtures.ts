import { RuleKey } from "./constraintFormat";

/** One stored value per rule type, in the form seed_data_v3.sql uses. Test data only. */
export const SEEDED_RULES: Record<RuleKey, string> = {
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
