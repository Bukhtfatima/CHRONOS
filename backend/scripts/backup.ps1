<#
.SYNOPSIS
    CHRONOS database backup (NFR-09): a verified pg_dump with 7 daily and 4 weekly backups.

.DESCRIPTION
    Run once a day (see docs/developer_setup/README.md for the Task Scheduler command).
    - Writes a custom-format dump (pg_dump -Fc) to <BackupDir>\daily\chronos_<date>_<time>.dump
    - Verifies it: pg_restore --list must read the whole archive, and it must not be empty.
    - On Sundays (or when the newest weekly backup is 7+ days old) copies it to <BackupDir>\weekly.
    - Keeps the newest 7 daily and 4 weekly backups and deletes older ones.
    - Appends one line per run to <BackupDir>\backup.log. Exit code 0 = success, 1 = failure.

    By default pg_dump runs inside the PostgreSQL Docker container (docker-compose.yml). Use
    -Local to run the pg_dump of a native PostgreSQL installation instead. Database name and
    user come from backend\.env; the password is never printed or written to the log.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File backend\scripts\backup.ps1
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File backend\scripts\backup.ps1 -BackupDir D:\chronos-backups
#>
[CmdletBinding()]
param(
    [string]$BackupDir = '',
    [string]$EnvFile = '',
    [string]$Container = 'chronos-db',
    [switch]$Local,
    [int]$KeepDaily = 7,
    [int]$KeepWeekly = 4
)

$ErrorActionPreference = 'Stop'

# Windows PowerShell 5.1 leaves $PSScriptRoot empty in parameter defaults, so set them here.
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $BackupDir) { $BackupDir = Join-Path $scriptDir '..\..\backups' }
if (-not $EnvFile) { $EnvFile = Join-Path $scriptDir '..\.env' }

function Read-EnvFile([string]$Path) {
    $values = @{}
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -match '^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$') {
            $values[$Matches[1]] = $Matches[2].Trim('"').Trim("'")
        }
    }
    return $values
}

function Write-BackupLog([string]$Message) {
    $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Add-Content -LiteralPath (Join-Path $BackupDir 'backup.log') -Value "$stamp $Message"
    Write-Output $Message
}

function Remove-OldBackups([string]$Folder, [int]$Keep) {
    Get-ChildItem -LiteralPath $Folder -Filter 'chronos_*.dump' |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip $Keep |
        Remove-Item -Force
}

$daily = Join-Path $BackupDir 'daily'
$weekly = Join-Path $BackupDir 'weekly'
New-Item -ItemType Directory -Force -Path $daily, $weekly | Out-Null
$BackupDir = (Resolve-Path -LiteralPath $BackupDir).Path

try {
    if (-not (Test-Path -LiteralPath $EnvFile)) { throw "Settings file not found: $EnvFile" }
    $envValues = Read-EnvFile $EnvFile
    $database = $envValues['POSTGRES_DB']
    $user = $envValues['POSTGRES_USER']
    if (-not $database -or -not $user) { throw 'POSTGRES_DB and POSTGRES_USER must be set in backend\.env' }

    $name = 'chronos_{0}.dump' -f (Get-Date -Format 'yyyy-MM-dd_HHmm')
    $target = Join-Path $daily $name

    if ($Local) {
        $env:PGPASSWORD = $envValues['POSTGRES_PASSWORD']
        $hostName = if ($envValues['POSTGRES_HOST']) { $envValues['POSTGRES_HOST'] } else { '127.0.0.1' }
        $port = if ($envValues['POSTGRES_PORT']) { $envValues['POSTGRES_PORT'] } else { '5432' }
        & pg_dump --host $hostName --port $port --username $user --dbname $database --format=custom --file $target
        if ($LASTEXITCODE -ne 0) { throw "pg_dump failed (exit code $LASTEXITCODE)" }
        & pg_restore --list $target | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Verification failed: pg_restore cannot read the backup' }
    }
    else {
        # Dump inside the container to a temporary file, verify it there, then copy it out.
        # (Piping binary output through PowerShell would corrupt the archive.)
        $inside = "/tmp/$name"
        & docker exec $Container pg_dump --username $user --dbname $database --format=custom --file $inside
        if ($LASTEXITCODE -ne 0) { throw "pg_dump failed (exit code $LASTEXITCODE)" }
        try {
            & docker exec $Container pg_restore --list $inside | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'Verification failed: pg_restore cannot read the backup' }
            & docker cp "${Container}:$inside" $target | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'Copying the backup out of the container failed' }
        }
        finally {
            & docker exec $Container rm -f $inside | Out-Null
        }
    }

    $size = (Get-Item -LiteralPath $target).Length
    if ($size -lt 1024) { throw "Verification failed: backup is only $size bytes" }

    $newestWeekly = Get-ChildItem -LiteralPath $weekly -Filter 'chronos_*.dump' |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    $weeklyDue = (Get-Date).DayOfWeek -eq 'Sunday' -or
        $null -eq $newestWeekly -or $newestWeekly.LastWriteTime -lt (Get-Date).AddDays(-7)
    if ($weeklyDue) { Copy-Item -LiteralPath $target -Destination (Join-Path $weekly $name) }

    Remove-OldBackups $daily $KeepDaily
    Remove-OldBackups $weekly $KeepWeekly
    $kept = "{0} daily, {1} weekly kept" -f
        @(Get-ChildItem -LiteralPath $daily -Filter 'chronos_*.dump').Count,
        @(Get-ChildItem -LiteralPath $weekly -Filter 'chronos_*.dump').Count
    Write-BackupLog ("OK {0} ({1:N0} bytes, verified{2}); {3}" -f $name, $size,
        $(if ($weeklyDue) { ', weekly copy' } else { '' }), $kept)
    exit 0
}
catch {
    Write-BackupLog "FAILED $($_.Exception.Message)"
    exit 1
}
finally {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}
