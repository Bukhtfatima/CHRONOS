#!/usr/bin/env bash
# CHRONOS database backup (NFR-09): a verified pg_dump with 7 daily and 4 weekly backups.
#
# Run once a day, e.g. with cron:  15 2 * * *  /path/to/chronos/backend/scripts/backup.sh
#   - writes a custom-format dump to $BACKUP_DIR/daily/chronos_<date>_<time>.dump
#   - verifies it: pg_restore --list must read the whole archive, and it must not be empty
#   - on Sundays (or when the newest weekly backup is 7+ days old) copies it to weekly/
#   - keeps the newest 7 daily and 4 weekly backups and deletes older ones
#   - appends one line per run to $BACKUP_DIR/backup.log; exit code 0 = success, 1 = failure
#
# By default pg_dump runs inside the PostgreSQL Docker container (docker-compose.yml).
# Set CHRONOS_BACKUP_LOCAL=1 to use a native pg_dump instead. Database name and user come from
# backend/.env; the password is never printed or logged.
#
# Settings (environment variables): BACKUP_DIR, ENV_FILE, CHRONOS_DB_CONTAINER,
# CHRONOS_BACKUP_LOCAL, KEEP_DAILY, KEEP_WEEKLY.
set -euo pipefail
# Git Bash on Windows would turn container paths like /tmp/x.dump into Windows paths.
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$SCRIPT_DIR/../../backups}"
ENV_FILE="${ENV_FILE:-$SCRIPT_DIR/../.env}"
CONTAINER="${CHRONOS_DB_CONTAINER:-chronos-db}"
KEEP_DAILY="${KEEP_DAILY:-7}"
KEEP_WEEKLY="${KEEP_WEEKLY:-4}"

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"
DAILY="$BACKUP_DIR/daily"
WEEKLY="$BACKUP_DIR/weekly"

log() {
  echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >>"$BACKUP_DIR/backup.log"
  echo "$*"
}

fail() {
  log "FAILED $*"
  exit 1
}

env_value() {  # reads KEY=value from backend/.env without executing the file
  sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$ENV_FILE" | tail -n 1 | tr -d '\r"'"'"
}

keep_newest() {  # keep_newest <folder> <count>
  ls -1t "$1"/chronos_*.dump 2>/dev/null | tail -n "+$(($2 + 1))" | while read -r old; do
    rm -f -- "$old"
  done
}

[ -f "$ENV_FILE" ] || fail "settings file not found: $ENV_FILE"
DATABASE="$(env_value POSTGRES_DB)"
DB_USER="$(env_value POSTGRES_USER)"
[ -n "$DATABASE" ] && [ -n "$DB_USER" ] || fail "POSTGRES_DB and POSTGRES_USER must be set in backend/.env"

NAME="chronos_$(date '+%Y-%m-%d_%H%M').dump"
TARGET="$DAILY/$NAME"

if [ "${CHRONOS_BACKUP_LOCAL:-0}" = "1" ]; then
  DB_HOST="$(env_value POSTGRES_HOST)"
  DB_PORT="$(env_value POSTGRES_PORT)"
  PGPASSWORD="$(env_value POSTGRES_PASSWORD)" pg_dump \
    --host "${DB_HOST:-127.0.0.1}" --port "${DB_PORT:-5432}" \
    --username "$DB_USER" --dbname "$DATABASE" --format=custom --file "$TARGET" \
    || fail "pg_dump failed"
  pg_restore --list "$TARGET" >/dev/null || fail "verification failed: pg_restore cannot read the backup"
else
  INSIDE="/tmp/$NAME"
  trap 'docker exec "$CONTAINER" rm -f "$INSIDE" >/dev/null 2>&1 || true' EXIT
  docker exec "$CONTAINER" pg_dump --username "$DB_USER" --dbname "$DATABASE" \
    --format=custom --file "$INSIDE" || fail "pg_dump failed"
  docker exec "$CONTAINER" pg_restore --list "$INSIDE" >/dev/null \
    || fail "verification failed: pg_restore cannot read the backup"
  HOST_TARGET="$TARGET"
  if command -v cygpath >/dev/null 2>&1; then HOST_TARGET="$(cygpath -w "$TARGET")"; fi  # Git Bash
  docker cp "$CONTAINER:$INSIDE" "$HOST_TARGET" >/dev/null \
    || fail "copying the backup out of the container failed"
fi

SIZE="$(wc -c <"$TARGET" | tr -d ' ')"
[ "$SIZE" -ge 1024 ] || fail "verification failed: backup is only $SIZE bytes"

WEEKLY_NOTE=""
NEWEST_WEEKLY="$(ls -1t "$WEEKLY"/chronos_*.dump 2>/dev/null | head -n 1 || true)"
if [ "$(date +%u)" = "7" ] || [ -z "$NEWEST_WEEKLY" ] \
  || [ -n "$(find "$NEWEST_WEEKLY" -mtime +6 2>/dev/null)" ]; then
  cp -- "$TARGET" "$WEEKLY/$NAME"
  WEEKLY_NOTE=", weekly copy"
fi

keep_newest "$DAILY" "$KEEP_DAILY"
keep_newest "$WEEKLY" "$KEEP_WEEKLY"
DAILY_COUNT="$(ls -1 "$DAILY"/chronos_*.dump 2>/dev/null | wc -l | tr -d ' ')"
WEEKLY_COUNT="$(ls -1 "$WEEKLY"/chronos_*.dump 2>/dev/null | wc -l | tr -d ' ')"
log "OK $NAME ($SIZE bytes, verified$WEEKLY_NOTE); $DAILY_COUNT daily, $WEEKLY_COUNT weekly kept"
