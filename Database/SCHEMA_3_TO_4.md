# Database: version 3 to version 4, for the generator owner

## Short answer

**Nothing breaks.** Version 4 (`schema4.sql`) is `schema3.sql` plus ten new
tables. No existing table, column, type, default or key is changed, renamed or
removed. This was checked on 26 Dec 2026 by building both on MariaDB 10.4 and
comparing their columns and keys. It was not compared with the live server.

A generator that works against version 3 reads and writes version 4 the same way.

## The one change to existing data

`access.sql` adds a row to `role` (`EXAM_OFFICER`, code `EO`) and gives that role
to administrators through the new `user_role` table. If the generator reads
`role`, expect one more row.

## New tables

| Table | Used for | Generator's part |
|---|---|---|
| `generation_run` | one row per request to generate | **reads and updates** |
| `timetable_entry` | the timetable a run produced | **writes** |
| `user_session`, `user_role`, `user_disabled` | sign-in and roles | none |
| `audit_event` | who changed what | none |
| `change_request` | suggested changes from colleges | none |
| `data_lock` | stops college editing | none |
| `college_signoff` | a college confirming its data | none |
| `student_semester_registration` | a student's enrolment for a semester; was missing from version 3 | none |

Some new tables refer to `users` and `role`. Deleting a user removes their
sessions and extra roles and blanks their name link on requests; it does not block
the delete.

## What the generator needs to add to work with the portal

Without this it runs as before, but a run asked for in the portal stays "waiting"
and no timetable is shown.

1. Take a row of `generation_run` with status `queued` and set it to `running`,
   only if it is still `queued`. It names the settings records to use.
2. While working, set `heartbeat_at = UTC_TIMESTAMP()` at least every 20 seconds.
3. Write the result and set the run to `done` (or `failed` with a message) in one
   transaction.
4. If an update of the run changes no row, it was cancelled: stop.

The full rules are at the top of `generation_run.sql`.

**Please check the result shape.** `timetable_entry` is our assumption: one row for
each course in each venue (`run_id`, `period` counted from 0 over the exam
calendar, `course_code`, `venue_code`, `students`). It has no invigilators. See
`timetable_result.sql`.

The generator needs its own database account able to update `generation_run` and
insert into `timetable_entry`; `deploy/database.ps1` does not create one.

## Older open questions, not caused by version 4

From reading `generation-logic/` on 25 Dec; the running generator may differ.

- Are `DbConfigLoader` and `ConstraintMapper` in the running generator?
- The session is read from the settings description, not the `session` field, and
  `semester`, `start_date`, `end_date` and `exam_category` are not read.
- Global excluded periods are printed but not applied.
- Venue rules are stored venue first, for example `ELT(CHM102)`. Is that expected?
- Only the period include and exclude rules are read.
- Venue ordering and scheduling policy numbers mean different things on the
  portal screens and in the generator.
