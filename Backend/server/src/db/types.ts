// Only the tables and columns the API reads. The schema is shared with the
// timetable generator and is never created or altered from here.
// Date and time columns arrive as strings (dateStrings).
import type { Generated } from 'kysely';

export interface Database {
  role: { id: number; code: string; name: string };
  user_session: { token_hash: string; user_id: number; expires_at: string; last_seen_at: Generated<string> };
  user_role: { user_id: number; role_id: number };
  user_disabled: { user_id: number };
  users: {
    id: number; username: string; password: string; role_id: number;
    college_id: number | null; department_id: number | null; staff_id: number | null; email: string | null;
  };
  centre: { id: number; Code: string; name: string | null; type: number | null; state: string | null };
  department: { ID: number; Code: string | null; Name: string; CollegeID: number };
  program: {
    ID: number; DeptID: number | null; code: string | null; Name: string; Duration: number | null;
    TCompU: number | null; TReqU: number | null; MinEU: number | null; EntryReq: string | null;
  };
  course: { code: string; title: string | null; unit: number | null; semester: number | null; enCount: number | null };
  student: {
    matricNo: string; fulLname: string | null; level: number | null;
    deptID: number | null; cenID: number; Programme: string;
  };
  staffmc: {
    serial: number; StaffID: string | null; Title: string; Surname: string | null; FirstName: string | null;
    MiddleName: string | null; StatusID: number | null; InUse: number | null; DutyCount: number | null; CollegeID: number;
  };
  venue: {
    ID: number; cenID: number | null; vCode: string; Name: string | null; Capacity: number | null;
    Type: number | null; Preference: number; actualcap: number | null; InUse: number;
  };
  registration: { regIDMC: number; matricNo: string; courseCode: string; session: string | null; semester: number | null };
  student_semester_registration: {
    id: number; student_id: string; session: string; semester: number; level: number | null; created_at: string | null;
  };
  audit_event: {
    id: Generated<number>; at: Generated<string>; actor_username: string | null; actor_role: string | null;
    action: string; record_type: string; record_id: string | null; before_value: string | null;
    after_value: string | null; reason: string | null; outcome: string;
  };
  generation_run: {
    id: Generated<number>; status: Generated<string>; general_settings_id: number | null; constraint_id: number | null;
    exclusion_snapshot_id: number | null; output_id: number | null; exam_id: number | null;
    optimization_id: number | null; requested_name: string; created_at: string; started_at: string | null;
    finished_at: string | null; heartbeat_at: string | null; message: string | null;
  };
  timetable_entry: {
    id: Generated<number>; run_id: number; period: number; course_code: string; venue_code: string;
    students: number | null;
  };
  college_signoff: {
    id: Generated<number>; college_id: number; session: string; semester: number; signed_name: string;
    signed_at: string;
  };
  data_lock: { id: Generated<number>; locked: number; changed_name: string; changed_at: string };
  change_request: {
    id: Generated<number>; type: string; category: string | null; kind: string | null; action: string | null;
    record_key: string | null; records: string | null; before_value: string | null; proposed_value: string | null;
    reason: string; status: string; requested_by: number | null; requested_name: string; college_id: number | null;
    department_id: number | null; created_at: string; decided_by: number | null; decided_name: string | null;
    decided_at: string | null; decision_note: string | null;
  };
  constraint_table: {
    id: number; name: string | null; record_date: string | null;
    period_inc_e: string | null; period_exc_e: string | null; venue_inc_e: string | null; venue_exc_e: string | null;
    period_inc_v: string | null; period_exc_v: string | null; exam_w_aft_e: string | null; exam_w_coin_e: string | null;
    exam_exc_e: string | null; front_l_e: string | null; staff_omit: string | null; staff_period_excl: string | null;
  };
  examtab: { id: number; schedule_policy: number | null; max_examl: number | null; min_examl: number | null; created_at: string | null };
  optimization_settings: {
    id: number; display_progress: number | null; opt_time: string | null; opt_cycle_count: number | null;
    exam_weight_time: number | null; exam_weight_cycle: number | null; created_at: string | null;
  };
  output_tab: {
    id: number; invigilator_ratio: number | null; invigilator_special_ratio: number | null; venue_alg: number | null;
    venue_alg_order: number | null; mix_exams: number | null; more_space: number | null; le_fullyinV: number | null;
    use_half_venue: number | null; select_staff_random: number | null; use_staff_ids: number | null;
    update_staff_duty: number | null; skip_week: number | null; gen_sitting_arr: number | null;
    save_file: number | null; save_to_db: number | null; created_at: string | null;
  };
  general_settings: {
    id: number; description: string | null; days_per_week: number; periods_per_day: number; semester: number | null;
    session: string | null; start_date: string | null; end_date: string | null; exam_category: number | null;
    campus_type: number | null; exam_level: string | null; exam_weeks: number | null;
  };
  period_exclusion_snapshots: {
    id: number; general_settings_id: number; name: string; excluded_periods: string; is_active: number;
    created_by: string; created_at: string;
  };
}
