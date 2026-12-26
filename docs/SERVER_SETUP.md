# Running the system

Starting and testing it on your own computer: see `NEW_SYSTEM_GUIDE.md`.

Three parts: MySQL (XAMPP), the web API (`Backend/server`, Node 24 or later) and
the web pages (`Timetable-generator`, React). The older Java API in
`Backend/untitled2` is kept for comparison; it has no sign-in sessions and none
of the newer screens work with it.

## 1. Database

Pick one.

**A new, empty database (`examtt4`).** This removes and recreates the tables in
`examtt4`, so only run it to start afresh:

```powershell
C:\xampp\mysql\bin\mysql.exe -u root -p -e "source Database/schema4.sql"
```

**Keep the data of an existing database.** Back it up and add what the web API
needs. It alters no existing table:

```powershell
$env:MYSQL_PWD = Read-Host 'root password'
$env:APP_DB_PASSWORD = Read-Host 'new password for the API account'
.\deploy\database.ps1 -Database examtt3 -BackupDir D:\backups
```

**Copy `examtt3` into `examtt4`** to try it without touching the original:

```powershell
C:\xampp\mysql\bin\mysqldump.exe -u root -p --single-transaction --result-file=examtt3.sql examtt3
C:\xampp\mysql\bin\mysql.exe -u root -p -e "CREATE DATABASE IF NOT EXISTS examtt4"
C:\xampp\mysql\bin\mysql.exe -u root -p examtt4 -e "source examtt3.sql"
.\deploy\database.ps1 -Database examtt4 -BackupDir D:\backups
```

`examtt3.sql` holds real records: delete it afterwards. The first run of
`database.ps1` makes every administrator an exam officer as well.

## 2. API

In `Backend/server`:

```powershell
npm ci
$env:DB_HOST='127.0.0.1'; $env:DB_PORT='3306'; $env:DB_NAME='examtt4'
$env:DB_USER='timetable_app'; $env:DB_PASSWORD=Read-Host 'API account password'
npm start
```

On your own XAMPP the defaults are enough: `npm start` alone uses `examtt4` as
`root`. It listens on `http://127.0.0.1:8080`. For local work `root` also works as
`DB_USER`, if you skipped `database.ps1`.

| Setting | Default | Purpose |
|---|---|---|
| `DB_HOST`, `DB_PORT` | `127.0.0.1`, `3306` | the MySQL server |
| `DB_USER`, `DB_PASSWORD` | `root`, empty | set both on a deployed server |
| `DB_NAME` | `examtt4` | |
| `HOST`, `PORT` | `127.0.0.1`, `8080` | where the API listens |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | the only other origin allowed; `https://…` makes the cookie HTTPS-only |

## 3. Web pages

In `Timetable-generator`:

```powershell
npm ci
npm start
```

Open `http://localhost:3000`.

## First account on an empty database

The first account needs no sign-in, and becomes administrator and exam officer.
With the API running:

```powershell
$password = Read-Host 'password for the first account'
Invoke-RestMethod http://localhost:8080/users/register -Method Post -ContentType 'application/json' -Body (@{ username = 'admin'; password = $password; role = @{ id = 1 } } | ConvertTo-Json)
```

`id = 1` is the administrator role in `schema4.sql`. Make other accounts on the
Users screen.

## Timetable generator

The real generator is a separate system and is not connected yet. It shares the
database: see the notes at the top of `Database/generation_run.sql` and
`Database/timetable_result.sql`. For trying the screens only,
`npm run stand-in` in `Backend/server` invents a timetable: never run it against
real data.

## Server deployment

See `deploy/DEPLOY.txt` (prepared, not fully rehearsed).

## Stopping

Press `Ctrl+C` in each window. If a port stays taken,
`netstat -ano | findstr :8080` shows the process holding it.
