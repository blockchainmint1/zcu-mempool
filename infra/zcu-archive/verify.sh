#!/usr/bin/env bash
# Read-only validation of the private ZCU archive node and its canonical chain identity.
set -euo pipefail
ROOT=/opt/zcu-archive
ENV_FILE="$ROOT/archive.env"
[ -f "$ENV_FILE" ] || { echo "ERROR: $ENV_FILE is missing" >&2; exit 1; }
# This root-written file contains only three validated IPv4 assignments.
# shellcheck source=/dev/null
source "$ENV_FILE"
systemctl is-active --quiet zcu-archive || { echo "ERROR: zcu-archive is not running" >&2; exit 1; }

listeners="$(ss -ltnH 'sport = :8747')"
[ -n "$listeners" ] || { echo "ERROR: private RPC is not listening on port 8747" >&2; exit 1; }
printf '%s\n' "$listeners"
if printf '%s\n' "$listeners" | awk '{print $4}' | grep -Eq '(^|:)(0\.0\.0\.0|\[::\]|::):8747$'; then
  echo "ERROR: archive RPC must never listen on all interfaces" >&2
  exit 1
fi
if ! printf '%s\n' "$listeners" | awk '{print $4}' | grep -Fxq "$ARCHIVE_PRIVATE_IP:8747"; then
  echo "ERROR: archive RPC is not bound to the configured private address" >&2
  exit 1
fi

exec python3 "$ROOT/verify_archive.py" \
  --rpc "http://$ARCHIVE_PRIVATE_IP:8747" \
  --public-rpc https://node-zcu.honest.money \
  --genesis "$ROOT/config/genesis.json" \
  --data-dir /mnt/data/zcu-archive \
  "$@"
