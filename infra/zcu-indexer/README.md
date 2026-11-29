# ZCU Indexer

Dedicated indexing box for the Zero Chill Units explorer.

The explorer reads live state (chain tip, balances, gas price, txpool) straight
from the ZCU node. But geth cannot answer "what has this address done", and the
node exposes no `trace_*` API — so address history, token transfers and the
richlist need an index. That is what this box builds.

## What runs here

| Service    | Purpose                                                   |
|------------|-----------------------------------------------------------|
| `postgres` | Stores blocks, transactions, logs and address rows        |
| `indexer`  | Follows the chain tip, writes rows, handles reorgs        |
| `api`      | History reads and matched-source verification records (bearer-token auth) |
| `verifier` | Isolated, bounded Solidity compiler; not publicly exposed |
| `nginx`    | TLS termination on `api.mempool.zerochill.com`             |

The normal public-read stack uses Docker Compose with `restart: unless-stopped`,
and Docker itself is enabled as a systemd service. The optional `balance-history`
profile is an exception: it uses `restart: "no"` and must be started explicitly
after a host reboot or process exit. While running, it reconnects lost database
sessions and reacquires its singleton lock before resuming from the saved checkpoint.

---

## Setting up a new box

### Step 1 — Launch the EC2 instance

In the AWS console, **EC2 → Instances → Launch instances**:

| Setting        | Value                          |
|----------------|--------------------------------|
| Name           | `zcu_indexer`                  |
| AMI            | Ubuntu Server 24.04 LTS        |
| Instance type  | `t3.small`                     |
| Key pair       | your existing key              |
| Storage        | 30 GiB, gp3                    |

Under **Network settings → Create security group**, add these inbound rules:

| Type       | Port | Source                    |
|------------|------|---------------------------|
| SSH        | 22   | My IP                     |
| HTTP       | 80   | Anywhere (0.0.0.0/0)      |
| HTTPS      | 443  | Anywhere (0.0.0.0/0)      |

Port 80 is needed for the TLS certificate challenge. Postgres is **not**
exposed — it only listens inside the Docker network.

Then **Elastic IPs → Allocate** and associate the new address with this
instance, so the IP survives a stop/start.

### Step 2 — Point DNS at it

Add an **A record**:

```
api.mempool.zerochill.com  →  <the elastic IP>
```

Wait a couple of minutes before continuing.

### Step 3 — Connect and install

SSH into the box, then become root:

```bash
sudo -i
```

Clone the repo and run the installer:

```bash
apt-get update && apt-get install -y git
git clone https://github.com/blockchainmint1/zcu-mempool.git /opt/zcu-mempool
bash /opt/zcu-mempool/infra/zcu-indexer/install.sh
```

The installer prints an **API token** at the end — copy it, you need it in step 6.

### Step 4 — Get the TLS certificate

```bash
bash /opt/zcu-indexer/certbot.sh
```

This checks DNS first and refuses to continue if the record is not live yet,
so it cannot burn a Let's Encrypt rate limit on a typo.

### Step 5 — Start everything

```bash
bash /opt/zcu-indexer/deploy.sh
```

It builds the images, starts the stack, waits for the API to answer, then prints
recent indexer progress. Backfill duration depends on chain size and node health:

```
indexed 0..49 (50 blocks, 0 txs, 0 logs) in 340ms  tip=26400 lag=26350
indexed 50..99 ...
```

The script exits after reporting status; the indexer keeps running in the background.

### Step 6 — Connect the explorer

In the Lovable project, add two secrets:

| Secret               | Value                                      |
|----------------------|--------------------------------------------|
| `ZCU_INDEXER_URL`    | `https://api.mempool.zerochill.com`         |
| `ZCU_INDEXER_TOKEN`  | the token the installer printed            |

Then publish the app. Address history and the richlist go live immediately.

---

## Day-to-day

**Deploy a code change** after reviewing the intended revision:

```bash
sudo -i
git -C /opt/zcu-mempool pull --ff-only
DEPLOY_COMMIT="$(git -C /opt/zcu-mempool rev-parse HEAD)" bash /opt/zcu-mempool/infra/zcu-indexer/deploy.sh
```

**Check status:**

```bash
cd /opt/zcu-indexer && docker compose ps
```

**Watch the indexer:**

```bash
cd /opt/zcu-indexer && docker compose logs -f --tail=50 indexer
```

**Check how far along it is** (run this from anywhere, with your token):

```bash
curl -s -H "Authorization: Bearer YOUR_TOKEN" \
  https://api.mempool.zerochill.com/stats
```

**Restart just one service:**

```bash
cd /opt/zcu-indexer && docker compose restart indexer
```

**Re-index from scratch** only after making and validating a backup; rebuilding
can take time and leaves historical pages incomplete until caught up. Verified
sources and token metadata must not be truncated:

```bash
cd /opt/zcu-indexer
docker compose stop indexer
bash /opt/zcu-indexer/backup.sh
docker compose exec -T postgres psql -U zcu -d zcu_index -c \
  "TRUNCATE blocks, logs, transactions, addresses; UPDATE index_state SET last_indexed_block = -1, last_indexed_hash = NULL;"
docker compose start indexer
```

---

## API reference

All endpoints require `Authorization: Bearer <API_TOKEN>` except `/health`.

| Endpoint                        | Returns                                     |
|---------------------------------|---------------------------------------------|
| `GET /health`                   | Liveness probe                              |
| `GET /stats`                    | Index progress and row counts               |
| `GET /address/:addr`            | Summary: tx count, contract flag, balance   |
| `GET /address/:addr/txs`        | Paginated transaction history               |
| `GET /address/:addr/tokens`     | Paginated ERC-20/721 transfers              |
| `GET /richlist`                 | Top holders by balance                      |

Pagination: `?page=1&pageSize=25` (max 100). Richlist uses
`?limit=100&offset=0` (max 500).

---

## Design notes

**Reorg safety.** Every pass re-checks the last `REORG_DEPTH` (default 12)
blocks against the chain before extending. If a stored hash no longer matches,
the indexer rolls back to the last agreeing height and re-indexes forward.
`blocks` cascades to `transactions` and `logs`, so a rollback is a single
chain-data `DELETE`, followed by recomputing the affected address counts and dates.
Null node replies never authorize rollback. A fork without a common ancestor
in the configured window pauses for operator investigation rather than guessing.

**Atomic checkpoints.** A batch's blocks, transactions, logs, address rows and
the `index_state` checkpoint all land in one Postgres transaction. The
checkpoint can never be ahead of the data it claims to describe, so a crash at
any moment resumes cleanly.

**Balances are read, not derived.** Mining rewards move value without a
top-level transaction, so balances cannot be summed from indexed transfers. The
indexer re-reads them from the node on a rolling basis, oldest first.

**Wei never touches a float.** Values are `NUMERIC(78,0)` in Postgres and
strings in JS, parsed with `BigInt`. `pg` is configured to hand back numerics
as strings specifically to prevent silent precision loss.

**Verification is isolated.** Public read queries never compile Solidity. The
API may store source/ABI only after bytecode verification; it cannot rewrite
indexed chain rows through its HTTP handlers. Compiler jobs run in the separate
resource-limited verifier with one admitted job and no queued backlog.

## Audit deployment and maintenance

Use the command block above on the **ZCU history/indexer box**, not `node-zcu`.
It makes a database backup before the integrity migration, builds the verifier
alongside the indexer/API, refreshes nginx and installs nightly backups and
twice-daily certificate checks. Backfill repair can temporarily lag the tip.

Main updates remain direct; the deploy script itself never pulls a moving
branch. The explicit pull in the operator block is separate from the pinned
archive deployment.

Local backups are stored under `/opt/zcu-indexer/data/backups/`. Remote disaster
recovery is **not configured** until an approved private `BACKUP_S3_URI` and
instance IAM role are supplied. The script uses AWS CLI instance-role credentials,
never a key stored in source. See [audit status](../AUDIT_REMEDIATION.md).

After choosing a backup archive, restore only into a separate test database first:

```bash
sudo -i
cd /opt/zcu-indexer
docker compose exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" zcu_restore_test'
```

Provide the chosen backup filename before running a restore; do not overwrite
the live database. A successful test restore and verified source-record checks
are required before calling remote disaster recovery complete.
