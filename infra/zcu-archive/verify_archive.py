#!/usr/bin/env python3
"""Bounded, read-only acceptance checks for the private ZCU archive node."""
import argparse
import json
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

CHAIN_ID = "0x55dc4a9"
GENESIS_HASH = "0x5955f084185288486e2917322958294b47e4a94156f4d02bbb918dfdadcd515a"
REQUIRED_COINBASE = "0xe3aa1b921b0865e4092eb2ce2672fcac3990bdfe"
MAX_RESPONSE = 16 * 1024 * 1024


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect())


def rpc(url, method, params=None, timeout=15):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params or []}).encode()
    request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    try:
        with OPENER.open(request, timeout=timeout) as response:
            raw = response.read(MAX_RESPONSE + 1)
    except (OSError, urllib.error.URLError) as error:
        raise RuntimeError(f"{method} request failed") from error
    if len(raw) > MAX_RESPONSE:
        raise RuntimeError(f"{method} response exceeded 16 MiB")
    envelope = json.loads(raw)
    if not isinstance(envelope, dict) or envelope.get("id") != 1:
        raise RuntimeError(f"{method} returned an invalid envelope")
    if envelope.get("error") is not None or "result" not in envelope:
        raise RuntimeError(f"{method} returned an error")
    return envelope["result"]


def quantity(value, label):
    if not isinstance(value, str) or not value.startswith("0x"):
        raise RuntimeError(f"Invalid {label}")
    return int(value, 16)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rpc", required=True)
    parser.add_argument("--public-rpc", required=True)
    parser.add_argument("--genesis", required=True)
    parser.add_argument("--data-dir", required=True)
    parser.add_argument("--initial", action="store_true")
    parser.add_argument("--require-synced", action="store_true")
    args = parser.parse_args()
    if args.initial and args.require_synced:
        raise RuntimeError("Choose only one acceptance mode")
    genesis_path = Path(args.genesis)
    if genesis_path.stat().st_size > MAX_RESPONSE:
        raise RuntimeError("Genesis file exceeds 16 MiB")
    genesis = json.loads(genesis_path.read_text())
    if genesis.get("config", {}).get("chainId") != 90031273:
        raise RuntimeError("Wrong genesis chain ID")

    if rpc(args.rpc, "eth_chainId") != CHAIN_ID:
        raise RuntimeError("Archive chain ID mismatch")
    block_zero = rpc(args.rpc, "eth_getBlockByNumber", ["0x0", False])
    if block_zero.get("hash") != GENESIS_HASH:
        raise RuntimeError("Archive genesis hash mismatch")
    print(f"Identity OK: chain 90031273; genesis {GENESIS_HASH}")

    if args.initial:
        print("Initial acceptance passed; synchronization and tracing checks remain.")
        return

    height = quantity(rpc(args.rpc, "eth_blockNumber"), "archive height")
    local_tip = rpc(args.rpc, "eth_getBlockByNumber", [hex(height), False])
    public_tip_height = quantity(rpc(args.public_rpc, "eth_blockNumber"), "public height")
    public_at_local = rpc(args.public_rpc, "eth_getBlockByNumber", [hex(height), False])
    if public_at_local.get("hash") != local_tip.get("hash"):
        raise RuntimeError("Archive and public chain disagree at the archive tip")
    peers = quantity(rpc(args.rpc, "net_peerCount"), "peer count")
    if peers < 1:
        raise RuntimeError("Archive has no authenticated peers")
    syncing = rpc(args.rpc, "eth_syncing")
    print(f"Canonical hash OK at block {height}; public tip {public_tip_height}; peers {peers}; syncing {syncing}")
    if args.require_synced:
        if syncing is not False:
            raise RuntimeError("Archive is still synchronizing")
        if public_tip_height - height > 2:
            raise RuntimeError("Archive is more than two blocks behind the public node")

    first = rpc(args.rpc, "eth_getBlockByNumber", ["0x1", False])
    first_balance = rpc(args.rpc, "eth_getBalance", [REQUIRED_COINBASE, {"blockHash": first["hash"], "requireCanonical": True}])
    quantity(first_balance, "block-one balance")
    recent_balance = rpc(args.rpc, "eth_getBalance", [REQUIRED_COINBASE, {"blockHash": local_tip["hash"], "requireCanonical": True}])
    quantity(recent_balance, "recent balance")
    print("Historical state OK: exact hash-pinned balances answered at blocks 1 and the archive tip")

    traced = False
    for candidate in range(height, max(-1, height - 32), -1):
        block = rpc(args.rpc, "eth_getBlockByNumber", [hex(candidate), False])
        if not block.get("transactions"):
            continue
        traces = rpc(args.rpc, "debug_traceBlockByHash", [block["hash"], {"tracer": "callTracer", "timeout": "15s", "reexec": 0, "tracerConfig": {"onlyTopCall": False}}])
        if not isinstance(traces, list) or len(traces) != len(block["transactions"]):
            raise RuntimeError("Archive returned incomplete transaction traces")
        print(f"Tracing OK at block {candidate} with {len(traces)} transaction trace(s)")
        traced = True
        break
    if not traced:
        print("Tracing not exercised: no transaction appeared in the latest 32 blocks", file=sys.stderr)

    usage = shutil.disk_usage(Path(args.data_dir))
    print(f"Data filesystem: {usage.free // (1024**3)} GiB free of {usage.total // (1024**3)} GiB")
    if args.require_synced:
        print("Archive acceptance passed. Independent monetary-evidence and replay audits are still required.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        sys.exit(1)
