// Invented data only. Fixed ids and timestamps so every run starts identically.
export const PASSWORD = 'parity-pass-1';
// Hash of PASSWORD as written by the Java API through POST /users/register.
export const JAVA_HASH = '$2a$10$O3p0.3/DezdRMB6N6hqTH..MRvOG6LVixraJDy4/EWRHyzQavAiYq';

const AT = '2020-03-04 05:06:07';

const roles = [
  { id: 1, name: 'ADMIN', code: 'AD', created_at: AT },
  { id: 2, name: 'COLLEGE_REP', code: 'CR', created_at: AT },
  { id: 3, name: 'DEPARTMENT_REP', code: 'DR', created_at: AT },
  { id: 4, name: 'STAFF', code: 'ST', created_at: AT },
  // Only the TypeScript API knows about exam officers.
  ...(process.env.PARITY_TARGET === 'ts' ? [{ id: 5, name: 'EXAM_OFFICER', code: 'EO', created_at: AT }] : []),
];

const user = (id, username, role_id, college_id = null, department_id = null, password = JAVA_HASH) =>
  ({ id, username, password, role_id, college_id, department_id, email: `${username}@example.test`, created_at: AT });

const settings = {
  id: 1, description: 'Parity settings', days_per_week: 5, periods_per_day: 3, semester: 1,
  session: '2030/2031', start_date: '2031-01-08', end_date: '2031-01-21', exam_category: 0,
  campus_type: 0, exam_level: '100,200', exam_weeks: 2, created_at: AT,
};

const base = [
  ['role', roles],
  ['centre', [
    { id: 1, Code: 'PC1', name: 'Parity College One', type: 1, state: 'Testshire', enCount: 100, totalVCap: 500, zoneCount: 2 },
    { id: 2, Code: 'PC2', name: 'Parity College Two', type: 1, state: 'Testshire', enCount: null, totalVCap: null, zoneCount: 0 },
    { id: 3, Code: 'PC3', name: 'Unused College', type: null, state: null, zoneCount: 0 },
  ]],
  ['staffmc', [
    { serial: 1, StaffID: 'PS001', Title: 'Dr', FirstName: 'Sample', MiddleName: null, Surname: 'Lecturer', ShortName: 'S Lecturer', StatusID: 1, InUse: 1, CollegeID: 1, DutyCount: 0 },
    { serial: 2, StaffID: 'PS002', Title: 'Mr', FirstName: 'Other', MiddleName: 'Q', Surname: 'Tutor', ShortName: 'O Tutor', StatusID: 1, InUse: 0, CollegeID: 2, DutyCount: 3 },
  ]],
  ['department', [
    { ID: 1, Name: 'Parity Studies', Code: 'PST', HODID: 1, CollegeID: 1 },
    { ID: 2, Name: 'Control Studies', Code: 'CST', HODID: null, CollegeID: 2 },
  ]],
  ['users', [
    user(1, 'parity_ad', 1),
    user(2, 'parity_cr', 2, 1),
    user(3, 'parity_dr', 3, 1, 1),
    user(4, 'parity_st', 4, 1, 1),
    user(5, 'parity_plain', 4, 1, 1, PASSWORD),
  ]],
  ['course', [
    { code: 'PAR101', title: 'First Sample Course', unit: 3, semester: 1, enCount: 40 },
    { code: 'PAR201', title: 'Second Sample Course', unit: 2, semester: 2, enCount: null },
  ]],
  ['program', [
    { ID: 1, Name: 'BSc Parity', code: 'BPA', NameCode: 'BSc Parity (BPA)', Duration: 4, TCompU: 100, TReqU: 120, MinEU: 12, EntryReq: 'None', newCodeID: 1, DeptID: 1, CollegeID: 1, CoordID: 1 },
    { ID: 2, Name: 'BSc Control', code: 'BCO', Duration: 4, DeptID: 2, CollegeID: 2 },
  ]],
  ['student', [
    { cenID: 1, matricNo: 'PAR-0001', fulLname: 'Student Alpha', Programme: 'BSc Parity', deptID: 1, DeptCode: 'PST', level: 100 },
    { cenID: 2, matricNo: 'PAR-0002', fulLname: 'Student Beta', Programme: 'BSc Control', deptID: 2, DeptCode: 'CST', level: 200 },
    { cenID: 1, matricNo: 'PAR/0003', fulLname: 'Student Slash', Programme: 'BSc Parity', deptID: 1, DeptCode: 'PST', level: 300 },
  ]],
  ['venue', [
    { ID: 1, Name: 'Hall One', vCode: 'PH1', Capacity: 100, actualcap: 80, Type: 1, cenID: 1, InUse: 1, Preference: 1 },
    { ID: 2, Name: 'Hall Two', vCode: 'PH2', Capacity: 50, actualcap: 40, Type: 2, cenID: 2, InUse: 0, Preference: 2 },
  ]],
  ['registration', [
    { regIDMC: 1, centreID: 1, ID: 1, session: '2030/2031', semester: 1, matricNo: 'PAR-0001', courseCode: 'PAR101', level: 100 },
  ]],
  ['general_settings', [settings]],
  ['period_exclusion_snapshots', [
    { id: 1, general_settings_id: 1, name: 'Active set', excluded_periods: '0,1,2,3', is_active: 1, created_by: 'parity_ad', created_at: AT },
    { id: 2, general_settings_id: 1, name: 'Spare set', excluded_periods: '', is_active: 0, created_by: 'parity_ad', created_at: '2020-02-01 10:00:00' },
  ]],
  ['constraint_table', [
    { id: 1, name: 'Older rules', record_date: '2020-01-01 09:00:00', period_inc_e: 'PAR101(1,2)' },
    { id: 2, name: 'Newer rules', record_date: '2020-02-01 09:00:00', exam_w_coin_e: 'PAR101(PAR201)', staff_omit: 'PS001' },
  ]],
  ['optimization_settings', [
    { id: 1, display_progress: 1, opt_time: '10', opt_cycle_count: 5, exam_weight_time: 1, exam_weight_cycle: 0, created_at: AT },
  ]],
  ['output_tab', [
    { id: 1, invigilator_ratio: 30, invigilator_special_ratio: 15, created_at: AT },
    { id: 2, invigilator_ratio: 25, invigilator_special_ratio: 10, venue_alg: 2, mix_exams: 0, created_at: '2020-02-01 10:00:00' },
  ]],
  ['examtab', [{ id: 1, schedule_policy: 1, max_examl: 3, min_examl: 1, created_at: AT }]],
];

/** Tables and rows, in insert order, for a named fixture. */
export function seed(fixture = 'base') {
  if (fixture === 'empty') return [['role', roles]];
  if (fixture === 'admin') return [...base, ['users', [user(6, 'admin', 1)]]];
  if (fixture === 'semtable') {
    // A second student's rows give the scoped roles something outside their scope.
    return [...base,
      ['registration', [
        { regIDMC: 2, centreID: 2, ID: 2, session: '2030/2031', semester: 1, matricNo: 'PAR-0002', courseCode: 'PAR101', level: 200 },
      ]],
      ['student_semester_registration', [
        { id: 1, student_id: 'PAR-0001', session: '2030/2031', semester: 1, level: 100, created_at: AT },
        { id: 2, student_id: 'PAR-0002', session: '2030/2031', semester: 1, level: 200, created_at: AT },
      ]],
    ];
  }
  if (fixture === 'base') return base;
  throw new Error(`Unknown fixture ${fixture}`);
}
