# Private ZCU archive server

**Status: prepared, not launched and not yet approved for replay.** This package builds a separate full-sync archive node for full balance history. It does not modify `node-zcu`, the public RPC, the current indexer database, or the running explorer, and it never starts the balance-history worker.

The canonical original `genesis.json` is now included from the official Honest Money ZCU installer. Bobby does not need to locate a separate copy. Its real genesis hash was verified with the pinned ZCU binary. See [PROVENANCE.md](PROVENANCE.md).

## Design

```text
Official ZCU peers (3)
        │ authenticated P2P, TCP 31347 only
        ▼
Dedicated archive EC2
  full sync from block zero
  --gcmode archive (retain every state)
  RPC 8747 bound only to its private VPC address
  HTTP API: eth,net,web3,debug
  no wallet, mining, admin, WebSocket or public RPC
        │
        │ AWS security group + UFW: indexer private IP only
        ▼
Existing ZCU indexer box
  balance-history worker remains OFF until separate approval
```

The archive and indexer must be in the **same AWS VPC**. Do not substitute either server's public IP and do not open port 8747 to the internet. If a different VPC or provider is necessary, stop for a separately reviewed private-network design.

## 1. Launch the separate server

In **AWS → EC2 → Instances → Launch instances**, use:

| Setting           | Preparation choice                               |
| ----------------- | ------------------------------------------------ |
| Name              | `zcu_archive`                                    |
| AMI               | Ubuntu Server 24.04 LTS, amd64                   |
| Network           | The **same VPC and region** as `zcu_mempool_api` |
| Starting capacity | 2 vCPU, 8 GiB RAM, 250 GiB gp3                   |
| Public address    | Allocate and associate an Elastic IP             |

The capacity is a **starting planning choice, not a measured final requirement** or price promise. Archive storage and synchronization time must be measured. No AWS resource has been purchased or launched by this preparation.

Create a dedicated security group with only these inbound rules:

| Port      | Source                                                          | Purpose             |
| --------- | --------------------------------------------------------------- | ------------------- |
| 22/TCP    | My IP, or the organization's approved EC2 Instance Connect rule | Administration      |
| 31347/TCP | `34.203.169.66/32`                                              | Official ZCU node1  |
| 31347/TCP | `34.204.141.211/32`                                             | Official ZCU node2  |
| 31347/TCP | `52.54.211.140/32`                                              | Official ZCU node3  |
| 8747/TCP  | The indexer server's **private IP** `/32`                       | Private archive RPC |

The current indexer private IP observed during deployment was `172.31.32.109`; confirm it in the AWS console rather than assuming it is unchanged. Do **not** add inbound rules for ports 80, 443, 8545, 8546, 8748 or 8751. Outbound HTTPS, DNS and P2P are required for building and synchronization.

## 2. Connect and collect the three addresses

Open the new archive server with the same approved console method used for the indexer. In the EC2 console, record:

1. The archive server's **private IPv4 address**.
2. Its allocated **public Elastic IPv4 address**.
3. The indexer server's **private IPv4 address**.

Then in the archive server's console:

```bash
sudo -i
```

The following template must receive the actual three addresses and the full approved ZCU mempool commit supplied after audit. Do not paste angle-bracket text literally.

```bash
COMMIT=<FULL_APPROVED_ZCU_MEMPOOL_COMMIT>
ARCHIVE_PRIVATE_IP=<ARCHIVE_PRIVATE_IPV4>
ARCHIVE_PUBLIC_IP=<ARCHIVE_ELASTIC_IPV4>
INDEXER_PRIVATE_IP=<INDEXER_PRIVATE_IPV4>
export COMMIT ARCHIVE_PRIVATE_IP ARCHIVE_PUBLIC_IP INDEXER_PRIVATE_IP

apt-get update && apt-get install -y git
[ -d /opt/zcu-mempool/.git ] || git clone https://github.com/blockchainmint1/zcu-mempool.git /opt/zcu-mempool
git -C /opt/zcu-mempool fetch origin main
git -C /opt/zcu-mempool cat-file -e "$COMMIT^{commit}"
STAGING="$(mktemp -d)"
git -C /opt/zcu-mempool archive "$COMMIT" infra/zcu-archive | tar -x -C "$STAGING"
bash "$STAGING/infra/zcu-archive/install.sh"
```

The installer:

- requires Ubuntu 24.04 amd64 and separate private archive/indexer addresses;
- verifies Go 1.21.13 against its official SHA-256;
- builds only ZCU geth commit `a877cbb27062ff7f42f8336075a911d1dc18ed4b`;
- refuses to overwrite an unrecognized non-empty data directory;
- initializes an empty data directory with the reviewed original genesis;
- independently rechecks the expected genesis hash in a disposable directory;
- installs a non-login `zcu-archive` user and hardened systemd service;
- restricts RPC using both UFW and the required AWS security group;
- starts archive synchronization but **not** balance replay.

## 3. Watch and verify synchronization

On the archive server:

```bash
/opt/zcu-archive/verify.sh
```

For live logs:

```bash
journalctl -u zcu-archive -f
```

`verify.sh` is read-only. It checks the private listener, exact chain ID and genesis hash, authenticated peer presence, canonical hash agreement with the public node at the archive's own height, old and recent hash-pinned balances, and transaction tracing when a recent block contains a transaction. A transaction-free 32-block window produces a warning rather than fabricated tracing coverage.

When synchronization appears complete:

```bash
/opt/zcu-archive/verify.sh --require-synced
```

This stricter check requires synchronization to report complete and the archive to be no more than two blocks behind the public node. It does not replace independent monetary evidence or a third-party audit.

## 4. Test isolation before connecting the indexer

From the **indexer server's** console, using the real archive private IP:

```bash
curl --max-time 10 -fsS http://<ARCHIVE_PRIVATE_IPV4>:8747 \
  -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}'
```

Expected result:

```json
{ "jsonrpc": "2.0", "id": 1, "result": "0x55dc4a9" }
```

From a computer **outside** that private VPC, the public Elastic IP must not answer RPC:

```bash
curl --max-time 5 http://<ARCHIVE_ELASTIC_IPV4>:8747
```

That command should time out or be refused. If it returns JSON, stop: the RPC is exposed and must be closed before continuing.

## 5. Remaining gates before full balance history

Do not run `docker compose --profile balance-history up` yet. Archive synchronization is only one prerequisite.

1. Third-party review of the exact archive package, pinned geth source and certificate design.
2. Real Ubuntu build, authenticated-peer synchronization and private firewall acceptance on the new host.
3. Representative archive timing, disk growth and production-read isolation measurements.
4. The separately reviewed independent StateDB evidence producer described in `infra/zcu-indexer/BALANCE_HISTORY_PREPARATION.md`, including transaction execution **and consensus finalization**.
5. Exact account closing-state fixtures, persistence/reorg tests and a tested indexer database restore.
6. Explicit approval of the exact indexer deployment and activation commit.

Only after those gates should the indexer receive `BALANCE_ARCHIVE_RPC_URL=http://<ARCHIVE_PRIVATE_IPV4>:8747`, the verified genesis file/digest, and an explicit replay start. Private HTTP is permitted without a bearer token only because both independent firewalls restrict it to the indexer. If a bearer token is added later, HTTPS becomes mandatory.

## Operations

Stop or start only the archive node:

```bash
systemctl stop zcu-archive
systemctl start zcu-archive
```

Inspect disk usage:

```bash
df -h /mnt/data/zcu-archive
du -sh /mnt/data/zcu-archive
```

Do not delete the archive data directory to fix a sync problem. Pause for review and preserve logs. Archive snapshots and an off-server indexer backup destination remain separate operational work; this package does not configure either.

## Limits of these controls (audit notes E1–E3)

- **"Authenticated peers" is not access control.** The chain software only checks that a peer presents the published network certificate; it does not prove the peer owns it, and that certificate ships in the public setup bundle. The firewall rules (TCP 31347 from the three official peers only) are what actually limit who can connect.
- **The `debug` API can change the node, not only read it.** On this geth version it includes calls such as `debug_setHead`, and it cannot be narrowed by flag. It is reachable only from the indexer's private address; if that server were compromised it could rewind the archive, which the replay worker's canonical-hash checks would then detect and stop on.
- **Host-level SSH.** By default UFW allows SSH from anywhere so EC2 Instance Connect keeps working, and the AWS security group restricts who reaches port 22. Setting the optional `ARCHIVE_ADMIN_SSH_CIDR` (exported before running `install.sh`) limits UFW to that one IPv4 range. A wrong value locks SSH out; recover by correcting the rule through the EC2 serial console or a user-data script.
