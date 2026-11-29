#!/usr/bin/env bash
# Verify the ORIGINAL genesis export in a disposable data directory, never the live node directory.
set -euo pipefail
die() { printf 'ERROR: %s\n' "$1" >&2; exit 1; }
GENESIS_FILE="${1:-}"
GETH_BIN="${BALANCE_GETH_BIN:-}"
[[ -f "$GENESIS_FILE" ]] || die "Pass the original ZCU genesis export file as the first argument"
[[ -n "$GETH_BIN" && -x "$GETH_BIN" ]] || die "BALANCE_GETH_BIN must name an audited ZCU geth executable (not Ethereum geth)"
[[ "$(stat -c '%s' "$GENESIS_FILE")" -le 16777216 ]] || die "Genesis file exceeds the 16 MiB bound"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/verify"
"$GETH_BIN" --datadir "$TMP/verify" init "$GENESIS_FILE" >"$TMP/init.log" 2>&1 || die "Genesis init failed in disposable directory"
# No HTTP/WS/IPC endpoint, no peers, no fixed listening ports, no live data directory.
"$GETH_BIN" --datadir "$TMP/verify" --networkid 90031273 --nodiscover --maxpeers 0 \
  --port 0 --authrpc.port 0 --ipcdisable \
  --exec 'eth.getBlock(0).hash' console >"$TMP/hash.out" 2>"$TMP/console.log" \
  || die "Disposable node could not verify the genesis hash"
grep -Fxq '"0x5955f084185288486e2917322958294b47e4a94156f4d02bbb918dfdadcd515a"' "$TMP/hash.out" \
  || die "Genesis export does not initialize to ZCU mainnet"
sha256sum "$GENESIS_FILE" | awk '{ print $1 }'