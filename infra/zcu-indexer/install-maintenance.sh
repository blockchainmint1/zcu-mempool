#!/usr/bin/env bash
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo 'Run sudo -i first'; exit 1; }
STACK_DIR="${STACK_DIR:-/opt/zcu-indexer}"
case "$STACK_DIR" in *[!a-zA-Z0-9_./-]*) echo 'Invalid stack directory'; exit 1 ;; esac
cat > /etc/cron.d/zcu-indexer-certbot <<EOF
17 3,15 * * * root STACK_DIR=$STACK_DIR bash $STACK_DIR/renew.sh >> /var/log/zcu-indexer-renew.log 2>&1
EOF
cat > /etc/cron.d/zcu-indexer-backup <<EOF
43 2 * * * root STACK_DIR=$STACK_DIR bash $STACK_DIR/backup.sh >> /var/log/zcu-indexer-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/zcu-indexer-certbot /etc/cron.d/zcu-indexer-backup
echo 'Installed twice-daily certificate checks and nightly backups.'