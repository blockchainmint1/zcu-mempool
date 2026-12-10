#!/usr/bin/env bash
# Build a dedicated, private ZCU archive node on a fresh Ubuntu 24.04 amd64 host.
# This script does not configure or start the balance-history replay worker.
set -euo pipefail

ROOT=/opt/zcu-archive
DATA_DIR=/mnt/data/zcu-archive
SOURCE_DIR=/opt/zcu-archive-src
GO_ROOT=/opt/zcu-go-1.21.13
GETH_COMMIT=a877cbb27062ff7f42f8336075a911d1dc18ed4b
GETH_REPO=https://github.com/blockchainmint1/zcu-geth.git
GO_VERSION=go1.21.13
GO_SHA256=502fc16d5910562461e6a6631fb6377de2322aad7304bf2bcd23500ba9dab4a7
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say() { printf '\n==> %s\n' "$1"; }
die() { printf '\nERROR: %s\n' "$1" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run as root after sudo -i"
[ "${ARCHIVE_PRIVATE_IP:-}" ] || die "Set ARCHIVE_PRIVATE_IP to this server's private VPC address"
[ "${ARCHIVE_PUBLIC_IP:-}" ] || die "Set ARCHIVE_PUBLIC_IP to this server's Elastic IP"
[ "${INDEXER_PRIVATE_IP:-}" ] || die "Set INDEXER_PRIVATE_IP to the indexer server's private VPC address"

python3 - "$ARCHIVE_PRIVATE_IP" "$ARCHIVE_PUBLIC_IP" "$INDEXER_PRIVATE_IP" "${ARCHIVE_ADMIN_SSH_CIDR:-}" <<'PY'
import ipaddress, sys
archive, public, indexer = map(ipaddress.ip_address, sys.argv[1:4])
for name, value in (("ARCHIVE_PRIVATE_IP", archive), ("INDEXER_PRIVATE_IP", indexer)):
    if value.version != 4 or not value.is_private:
        raise SystemExit(f"{name} must be a private IPv4 address")
if public.version != 4 or not public.is_global:
    raise SystemExit("ARCHIVE_PUBLIC_IP must be the server's public Elastic IPv4 address")
admin = sys.argv[4] if len(sys.argv) > 4 else ""
if admin:
    try:
        network = ipaddress.ip_network(admin, strict=True)
    except ValueError:
        raise SystemExit("ARCHIVE_ADMIN_SSH_CIDR must be an exact IPv4 range such as 198.51.100.7/32")
    if network.version != 4 or network.prefixlen < 8:
        raise SystemExit("ARCHIVE_ADMIN_SSH_CIDR must be an IPv4 range no broader than /8")
if archive == indexer:
    raise SystemExit("The archive and indexer must be separate servers")
PY

# shellcheck source=/dev/null
. /etc/os-release
[ "$ID" = ubuntu ] && [ "$VERSION_ID" = 24.04 ] || die "A fresh Ubuntu 24.04 host is required"
[ "$(dpkg --print-architecture)" = amd64 ] || die "The pinned build supports amd64 only"
for file in config/genesis.json config/static-nodes.json config/root_public_key.pem config/node_cert.pem verify_archive.py verify.sh; do
  [ -f "$SCRIPT_DIR/$file" ] || die "Missing reviewed configuration: $file"
done
if [ -e "$DATA_DIR/geth/chaindata/CURRENT" ]; then
  say "Preserving the existing archive chain database"
elif [ -e "$DATA_DIR" ] && [ "$(find "$DATA_DIR" -mindepth 1 -maxdepth 1 | head -n1)" ]; then
  die "$DATA_DIR is non-empty but is not an initialized archive; stop for review"
fi

say "Installing build and host prerequisites"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq build-essential ca-certificates curl git openssl python3 rsync ufw

if ! "$GO_ROOT/bin/go" version 2>/dev/null | grep -Fq "$GO_VERSION"; then
  say "Installing the pinned Go compiler"
  TMP_GO="$(mktemp -d)"
  trap 'rm -rf "$TMP_GO"' EXIT
  curl --max-time 180 -fsSL "https://go.dev/dl/$GO_VERSION.linux-amd64.tar.gz" -o "$TMP_GO/go.tar.gz"
  echo "$GO_SHA256  $TMP_GO/go.tar.gz" | sha256sum -c -
  tar -xzf "$TMP_GO/go.tar.gz" -C "$TMP_GO"
  rm -rf "$GO_ROOT"
  mv "$TMP_GO/go" "$GO_ROOT"
  rm -rf "$TMP_GO"
  trap - EXIT
fi
export PATH="$GO_ROOT/bin:$PATH"
go version

say "Fetching and building the exact reviewed ZCU source"
if [ ! -d "$SOURCE_DIR/.git" ]; then
  [ ! -e "$SOURCE_DIR" ] || die "$SOURCE_DIR exists but is not a git checkout"
  git clone "$GETH_REPO" "$SOURCE_DIR"
fi
[ "$(git -C "$SOURCE_DIR" remote get-url origin)" = "$GETH_REPO" ] || die "Unexpected ZCU source origin"
git -C "$SOURCE_DIR" fetch origin "$GETH_COMMIT"
git -C "$SOURCE_DIR" checkout --detach "$GETH_COMMIT"
[ "$(git -C "$SOURCE_DIR" rev-parse HEAD)" = "$GETH_COMMIT" ] || die "ZCU source pin mismatch"
git -C "$SOURCE_DIR" diff --quiet || die "ZCU source has unreviewed working-tree edits"
git -C "$SOURCE_DIR" diff --cached --quiet || die "ZCU source has unreviewed staged edits"
make -C "$SOURCE_DIR" -j2 geth

say "Installing the archive configuration and binary"
if ! id zcu-archive >/dev/null 2>&1; then
  useradd --system --home-dir "$ROOT" --shell /usr/sbin/nologin zcu-archive
fi
mkdir -p "$ROOT/bin" "$ROOT/config" "$DATA_DIR"
install -m 0755 "$SOURCE_DIR/build/bin/geth" "$ROOT/bin/geth"
install -m 0644 "$SCRIPT_DIR/config/genesis.json" "$ROOT/config/genesis.json"
install -m 0644 "$SCRIPT_DIR/config/static-nodes.json" "$ROOT/config/static-nodes.json"
install -m 0644 "$SCRIPT_DIR/config/root_public_key.pem" "$ROOT/config/root_public_key.pem"
install -m 0644 "$SCRIPT_DIR/config/node_cert.pem" "$ROOT/config/node_cert.pem"
install -m 0644 "$SCRIPT_DIR/verify_archive.py" "$ROOT/verify_archive.py"
install -m 0755 "$SCRIPT_DIR/verify.sh" "$ROOT/verify.sh"
cat > "$ROOT/archive.env" <<EOF
ARCHIVE_PRIVATE_IP=$ARCHIVE_PRIVATE_IP
ARCHIVE_PUBLIC_IP=$ARCHIVE_PUBLIC_IP
INDEXER_PRIVATE_IP=$INDEXER_PRIVATE_IP
EOF
chmod 0644 "$ROOT/archive.env"
openssl x509 -in "$ROOT/config/node_cert.pem" -noout -checkend 0
openssl pkey -pubin -in "$ROOT/config/root_public_key.pem" -noout
chown -R zcu-archive:zcu-archive "$DATA_DIR"
chown -R root:root "$ROOT"
chmod 0755 "$ROOT" "$ROOT/bin" "$ROOT/config"

if [ ! -e "$DATA_DIR/geth/chaindata/CURRENT" ]; then
  say "Initializing the empty archive from the verified original genesis"
  sudo -u zcu-archive "$ROOT/bin/geth" --datadir "$DATA_DIR" init "$ROOT/config/genesis.json"
fi
install -o zcu-archive -g zcu-archive -m 0644 "$ROOT/config/static-nodes.json" "$DATA_DIR/static-nodes.json"
# Re-run the independent disposable-directory check without relying on another package.
TMP_VERIFY="$(mktemp -d)"
trap 'rm -rf "$TMP_VERIFY"' EXIT
chown zcu-archive:zcu-archive "$TMP_VERIFY"
chmod 0700 "$TMP_VERIFY"
sudo -u zcu-archive "$ROOT/bin/geth" --datadir "$TMP_VERIFY" init "$ROOT/config/genesis.json" >/dev/null 2>&1
GENESIS_HASH="$(sudo -u zcu-archive "$ROOT/bin/geth" --datadir "$TMP_VERIFY" --networkid 90031273 --nodiscover --maxpeers 0 --port 0 --authrpc.port 0 --ipcdisable --exec 'eth.getBlock(0).hash' console 2>/dev/null | tail -n1)"
rm -rf "$TMP_VERIFY"
trap - EXIT
[ "$GENESIS_HASH" = '"0x5955f084185288486e2917322958294b47e4a94156f4d02bbb918dfdadcd515a"' ] || die "Genesis identity mismatch"
sha256sum "$ROOT/bin/geth" "$ROOT/config/genesis.json" > "$ROOT/build-sha256.txt"
chown root:root "$ROOT/build-sha256.txt"

say "Writing the private-only archive service"
cat > "$ROOT/bin/start-archive-geth.sh" <<EOF
#!/usr/bin/env bash
set -eu
exec $ROOT/bin/geth \\
  --datadir $DATA_DIR \\
  --networkid 90031273 \\
  --port 31347 \\
  --nat extip:$ARCHIVE_PUBLIC_IP \\
  --syncmode full \\
  --gcmode archive \\
  --snapshot=false \\
  --txlookuplimit 0 \\
  --nodiscover \\
  --bootnodes "" \\
  --maxpeers 8 \\
  --http \\
  --http.addr $ARCHIVE_PRIVATE_IP \\
  --http.port 8747 \\
  --http.vhosts localhost,127.0.0.1,$ARCHIVE_PRIVATE_IP \\
  --http.api eth,net,web3,debug \\
  --authrpc.addr 127.0.0.1 \\
  --authrpc.port 0 \\
  --ipcdisable \\
  --zcu.rootkey $ROOT/config/root_public_key.pem \\
  --zcu.authkey $ROOT/config/node_cert.pem
EOF
chmod 0755 "$ROOT/bin/start-archive-geth.sh"
chown root:root "$ROOT/bin/start-archive-geth.sh"
cat > /etc/systemd/system/zcu-archive.service <<EOF
[Unit]
Description=Private ZCU full-sync archive node
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=zcu-archive
Group=zcu-archive
WorkingDirectory=$ROOT
Environment=HOME=$ROOT
ExecStart=$ROOT/bin/start-archive-geth.sh
Restart=on-failure
RestartSec=10
TimeoutStopSec=300
LimitNOFILE=65536
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectHome=true
ProtectSystem=strict
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
ReadWritePaths=$DATA_DIR
RestrictSUIDSGID=true
RestrictRealtime=true
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6

[Install]
WantedBy=multi-user.target
EOF

say "Restricting RPC to the indexer and P2P to official peers"
ufw default deny incoming
ufw default allow outgoing
if [ -n "${ARCHIVE_ADMIN_SSH_CIDR:-}" ]; then
  ufw allow from "$ARCHIVE_ADMIN_SSH_CIDR" to any port 22 proto tcp
else
  # Default keeps EC2 Instance Connect working; the security group limits who reaches port 22.
  ufw allow OpenSSH
fi
ufw allow from "$INDEXER_PRIVATE_IP" to "$ARCHIVE_PRIVATE_IP" port 8747 proto tcp
for peer in 34.203.169.66 34.204.141.211 52.54.211.140; do
  ufw allow from "$peer" to any port 31347 proto tcp
done
ufw --force enable
if ufw status | grep -E '^8747(/tcp)?[[:space:]]+ALLOW[[:space:]]+(IN[[:space:]]+)?(Anywhere|0\.0\.0\.0/0)' >/dev/null; then
  die "A broad RPC firewall rule remains; remove it before continuing"
fi

systemctl daemon-reload
systemctl enable zcu-archive
systemctl restart zcu-archive
say "Waiting for the private RPC identity check"
for attempt in $(seq 1 30); do
  if "$ROOT/verify.sh" --initial; then
    break
  fi
  [ "$attempt" = 30 ] && die "Archive did not pass initial verification; inspect journalctl -u zcu-archive"
  sleep 2
done

cat <<EOF

Archive installation passed its initial identity checks.
The balance-history replay worker was NOT installed or started.

Next: watch synchronization with:
  $ROOT/verify.sh

After synchronization completes, run:
  $ROOT/verify.sh --require-synced
EOF
