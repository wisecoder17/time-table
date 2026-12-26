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

## All questions for the generator owner

From reading the copy of the generator in `generation-logic/`; the one actually
running may differ.

**Connecting to the portal** (needed for the Generate button)

1. Can it follow the four steps above?
2. Does the `timetable_entry` shape fit its output? Should invigilators be in it?
3. Which database does it read? The copy here points to `bellsMCDB` on port 3307.

**What it reads from the settings**

4. Are `DbConfigLoader` and `ConstraintMapper` in the running generator, and in
   what version?
5. The session is read from the settings description, not the `session` field, and
   `semester`, `start_date`, `end_date` and `exam_category` are not read. Can it
   take them from `general_settings`?
6. Global excluded periods are printed but not applied. When will they be?
7. When no settings record is given, the excluded-periods fallback takes any active
   snapshot, whatever settings record it belongs to. Is that intended?
8. Venue ordering and scheduling policy numbers mean different things on the
   portal screens and in the generator. Which meanings are right?
9. Which output settings does it actually use?
10. Is `venue.actual_capacity` the exam capacity it uses?

**Scheduling rules**

11. Only the period include and exclude rules are read. When will the other ten be?
12. `venue_inc_e` and `venue_exc_e` are stored venue first, for example
    `ELT(CHM102)`. The original interface document writes the exam first. Which
    does it expect?
13. Collective and sequence rules have three written forms: `BIO102,CHM102`,
    `CHM101(PHY102)` and `(a,b)`. Which one? The portal stores the first.
14. Will it read combined (slashed) courses from `slashedc`? The portal has no
    screen for them until it does.

**Registrations**

15. Version 4 adds `student_semester_registration`, which version 3 lacked. Does
    the generator expect semester enrolment to be kept somewhere else?
16. What is `registration.ID`? The portal cannot register a course without a value
    for it.
17. Can we agree on one schema file and one set of sample data for both systems?
