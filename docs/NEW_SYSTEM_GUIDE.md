# The new system: what changed, how to start it, how to test it

For someone who knows the old portal. Written 26 Dec 2026.

## What changed

| Before | Now |
|---|---|
| Java API | TypeScript API in `Backend/server` (Java is still in the repo, unused) |
| Database `examtt3` | `examtt4`: the same tables, plus new ones. `examtt3` is left alone |
| The browser said who you were | Real sign-in sessions, checked by the server on every request |
| One role per account | Several roles per account, including a new **Exam Officer** |
| "Generate" only said it had started | A run is recorded with a status, and its timetable can be viewed |

New screens and features: Audit Log, Requests, Accounts & Roles, data lock,
college sign-off, data checks before a run, run status, timetable view with CSV
download. Saving the rules screen no longer wipes rules.

## Start it (XAMPP)

1. Start **MySQL** in the XAMPP Control Panel.
2. Load the database, once. It creates `examtt4` and does not touch `examtt3`.
   Running it again puts `examtt4` back to the file's contents.

   ```powershell
   C:\xampp\mysql\bin\mysql.exe -u root -e "source C:/Users/Wise/Desktop/time-table/Database/examtt4_upload.sql"
   ```

   Add `-p` if your MySQL root has a password. In phpMyAdmin, **Import** the same
   file instead (start Apache too).
3. Start the API, in its own window:

   ```powershell
   cd C:\Users\Wise\Desktop\time-table\Backend\server; npm start
   ```

4. Start the pages, in another window:

   ```powershell
   cd C:\Users\Wise\Desktop\time-table\Timetable-generator; npm start
   ```

5. Open `http://localhost:3000`.

The API now points to `examtt4` on XAMPP by itself (`src/config.ts`). If root has
a password, run `$env:DB_PASSWORD = Read-Host 'root password'` before step 3.
On a new computer, run `npm ci` once in both folders. Node 24 or later.

**About the data in the upload file:** it comes from the test copy of `examtt3`,
so it may differ from what is in your XAMPP today, and holds a few test accounts
and edits. To use your own `examtt3` data instead, see "Copy `examtt3` into
`examtt4`" in `SERVER_SETUP.md`. The file holds records: do not commit or share it.

## Sign-ins

The `local_` accounts are for testing. Their shared password is at the top of
`Backend/server/parity/seed.mjs`. Delete them before real use.

| Username | Roles | Use it for |
|---|---|---|
| `local_officer` | Exam Officer, Staff | **setup, generating**, lock, approvals |
| `local_tester` | Administrator, Exam Officer | everything, including accounts |
| `local_admin2` | Administrator only | checking what an administrator cannot do |
| `local_rep` | College Rep | switched off: enable it under Accounts & Roles first |
| `local_dept`, `local_newrep` | Department Rep | department view |
| `local_lecturer` | Staff | staff view |
| `admin1`, `dean_sci`, `hod_csc` | Admin + Officer, College Rep, Department Rep | your existing accounts and passwords |

## Who sees what

| Screen | Admin | Officer | College rep | Dept rep | Staff |
|---|---|---|---|---|---|
| Overview | yes | yes | yes | yes | yes |
| Student Registry | edit | edit | edit, own college | view | no |
| Academic Staff | edit | edit | edit, own college | view | view |
| Curriculum Assets | edit | edit | view | view | view |
| Physical Venues | edit | edit | view | no | no |
| Course Registrations | view | view | view | view | no |
| Colleges & Departments | edit | view | no | no | no |
| Requests | decide | decide | submit | submit | submit |
| Timetable Grid, System Calibration | view | **edit and generate** | no | no | no |
| Audit Log | all | setup records | no | no | no |
| Accounts & Roles | yes | no | no | no | no |

Only the Exam Officer can generate, cancel a run, change the setup or lock data.

## A full cycle, to test

1. **Officer:** System Calibration: check session, semester, dates, periods and rules.
2. **College rep:** correct students and staff, then **Confirm our data** on the Overview.
3. **Officer:** lock the data on the Overview. Reps can no longer edit.
4. **Officer:** Timetable Grid: read the data checks, then **Generate**.
5. The run shows as waiting until a generator takes it. Press **Refresh**.
6. When it is finished, **View timetable**, then download the CSV.

The data checks will warn that there are no registrations: the settings say
2025/2026 semester 1, but the registrations are for 2023/2024 semester 2. Change
one or load the other before testing a real run.

## Testing with the real generator

Point the generator at `examtt4` instead of `examtt3`. Its existing tables are
unchanged, so it can read them as before.

**It will not yet answer the portal's Generate button.** To do that it has to pick
up the run, report progress and write the result: the four steps in
`Database/SCHEMA_3_TO_4.md`. Until then:

- to test the generator itself, run it as you do today, against `examtt4`;
- to test the portal's screens, run `npm run stand-in` in `Backend/server`. It
  **invents** a timetable with no clash or capacity checks. Stop it before the
  real generator is connected, or it takes the runs.

## Not there yet

Publishing a timetable to staff and students, "My schedule", printing,
invigilators, and a finished server deployment (`deploy/DEPLOY.txt`).
