# Backs up the database, then (unless -BackupOnly) adds the web API's tables and
# its own restricted account. It alters no existing table and can be run again.
#
#   .\database.ps1 -Database examtt3 -BackupDir D:\backups -BackupOnly
#   .\database.ps1 -Database examtt3 -BackupDir D:\backups
#
# The administrator's password is read from MYSQL_PWD and the new account's from
# APP_DB_PASSWORD, so neither appears on a command line.
param(
  [Parameter(Mandatory = $true)][string]$Database,
  [Parameter(Mandatory = $true)][string]$BackupDir,
  [switch]$BackupOnly,
  [string]$DbHost = '127.0.0.1',
  [int]$Port = 3306,
  [string]$AdminUser = 'root',
  [string]$AppUser = 'timetable_app',
  [string]$MySqlBin = 'C:\xampp\mysql\bin'
)
$ErrorActionPreference = 'Stop'

if ($Database -notmatch '^\w+$') { throw "Unexpected database name: $Database" }
if ($AppUser -notmatch '^\w+$') { throw "Unexpected account name: $AppUser" }
$password = $env:APP_DB_PASSWORD
if (-not $BackupOnly) {
  if (-not $password -or $password.Length -lt 16) { throw 'Set APP_DB_PASSWORD to at least 16 characters.' }
  if ($password -notmatch '^[\x21-\x7e]+$' -or $password -match "['\\]") {
    throw 'APP_DB_PASSWORD may use plain letters, digits and symbols, but no space, quote or backslash.'
  }
}

$connect = @("--host=$DbHost", "--port=$Port", "--user=$AdminUser", '--protocol=tcp')

function Invoke-Sql([string]$Statement) {
  $out = $Statement | & "$MySqlBin\mysql.exe" @connect --batch --skip-column-names $Database
  if ($LASTEXITCODE -ne 0) { throw 'The database refused a statement.' }
  return $out
}

New-Item -ItemType Directory -Force $BackupDir | Out-Null
$backup = Join-Path (Resolve-Path $BackupDir) ("{0}-{1}.sql" -f $Database, (Get-Date -Format 'yyyyMMdd-HHmmss'))
& "$MySqlBin\mysqldump.exe" @connect --single-transaction --routines --triggers "--result-file=$backup" $Database
if ($LASTEXITCODE -ne 0) { throw 'The backup failed. Nothing was changed.' }
if (-not ((Get-Content $backup -Tail 3) -match 'Dump completed')) { throw "The backup is incomplete: $backup" }
Write-Host "Backup written: $backup"
if ($BackupOnly) { return }

# access.sql gives the exam officer role to every administrator each time it
# runs, so it runs only on a database that does not have it yet.
$hasAccess = Invoke-Sql "SHOW TABLES LIKE 'user_session';"
$files = 'audit_event', 'access', 'change_request', 'data_lock', 'generation_run', 'timetable_result', 'college_signoff', 'semester_registration'
foreach ($name in $files) {
  if ($name -eq 'access' -and $hasAccess) { Write-Host 'access.sql: already applied, skipped'; continue }
  $file = (Resolve-Path (Join-Path $PSScriptRoot "..\Database\$name.sql")).Path -replace '\\', '/'
  Invoke-Sql "source $file" | Out-Null
  Write-Host "$name.sql: applied"
}

# The API reads and writes rows and changes no structure. It can add to the
# audit log but not rewrite it. This only ever adds rights: an account that
# already exists keeps its password and what it may do in other databases.
$sql = foreach ($from in 'localhost', '127.0.0.1') {
  "CREATE USER IF NOT EXISTS '$AppUser'@'$from' IDENTIFIED BY '$password';"
  foreach ($table in Invoke-Sql "SHOW FULL TABLES WHERE Table_type = 'BASE TABLE';") {
    $table = ($table -split "`t")[0]
    $rights = if ($table -eq 'audit_event') { 'SELECT, INSERT' } else { 'SELECT, INSERT, UPDATE, DELETE' }
    "GRANT $rights ON ``$Database``.``$table`` TO '$AppUser'@'$from';"
  }
}
Invoke-Sql ($sql -join "`n") | Out-Null
Write-Host "Account $AppUser is ready."
