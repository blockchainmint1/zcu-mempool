#!/usr/bin/env bash
# Full custom-format backup, including non-rebuildable sources and token metadata.
# Set BACKUP_S3_URI in .env only after creating a private bucket and granting the
# instance role write access. Without it local backups still run, but are not DR.
set -euo pipefail
umask 077
STACK_DIR="${STACK_DIR:-/opt/zcu-indexer}"
cd "$STACK_DIR"
mkdir -p data/backups
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="data/backups/zcu-$STAMP.dump"
trap 'rm -f "$FILE.partial"' EXIT
docker compose exec -T postgres sh -c 'exec pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$FILE.partial"
[ -s "$FILE.partial" ] || { echo 'Backup was empty'; exit 1; }
docker compose exec -T postgres pg_restore --list < "$FILE.partial" >/dev/null
mv "$FILE.partial" "$FILE"
DEST="${BACKUP_S3_URI:-$(sed -n 's/^BACKUP_S3_URI=//p' .env | tail -1)}"
if [ -n "$DEST" ]; then
  case "$DEST" in s3://*) ;; *) echo 'BACKUP_S3_URI must be a private s3:// bucket path'; exit 1 ;; esac
  command -v aws >/dev/null || { echo 'Install the AWS CLI and grant the instance role bucket access before enabling remote backups'; exit 1; }
  aws s3 cp "$FILE" "${DEST%/}/$(basename "$FILE")" --sse AES256 --only-show-errors
  echo 'Local and off-server backup completed.'
else
  echo 'Local backup completed. Off-server backup is not configured.'
fi
# Remove old dumps only after the current backup and any configured upload succeed.
find data/backups -maxdepth 1 -type f -name 'zcu-*.dump' -mtime +30 -delete