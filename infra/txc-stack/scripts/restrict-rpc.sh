#!/usr/bin/env bash
# Run on the TEXITcoin host only, passing its confirmed node config path.
# Writes a backup and restricts RPC; does not restart the node automatically.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo 'Run sudo -i first'; exit 1; }
CONFIG="${1:?Pass the confirmed path to the host texitcoin.conf}"
STACK_DIR="${STACK_DIR:-/opt/txc-stack}"
[ -f "$CONFIG" ] || { echo 'Node config not found; nothing changed'; exit 1; }
cd "$STACK_DIR"
SUBNETS="$(docker compose ps -q | xargs -r docker inspect --format '{{range $name,$net := .NetworkSettings.Networks}}{{println $name}}{{end}}' | sort -u | xargs -r docker network inspect --format '{{range .IPAM.Config}}{{println .Subnet}}{{end}}' | sort -u)"
[ -n "$SUBNETS" ] || { echo 'No running Docker networks found; nothing changed'; exit 1; }
export CONFIG SUBNETS
python3 - <<'PY'
import ipaddress, os, pathlib, shutil, datetime
config = pathlib.Path(os.environ['CONFIG'])
networks = [ipaddress.ip_network(s) for s in os.environ['SUBNETS'].split()]
if not networks or any(not n.is_private for n in networks):
    raise SystemExit('Unexpected Docker network; nothing changed')
backup = str(config) + '.before-rpc-restriction-' + datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d%H%M%S')
shutil.copy2(config, backup)
lines = [line for line in config.read_text().splitlines() if not line.strip().startswith(('rpcbind=', 'rpcallowip='))]
lines += ['rpcbind=0.0.0.0', 'rpcallowip=127.0.0.1'] + ['rpcallowip=' + str(n) for n in networks]
config.write_text('\n'.join(lines) + '\n')
print('RPC config restricted to loopback and running Docker subnets; backup saved.')
PY
echo 'Restart the confirmed node service during maintenance, then check the wallet and explorer.'