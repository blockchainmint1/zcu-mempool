# Full ZCU balance history — prepared, not deployed

## What this prepares

An opt-in worker records every changed account's exact **block-closing balance**, starting at genesis. The existing explorer/indexer remain the public read path. The worker uses a **separate private archive node** that replays ZCU's actual consensus and EVM execution, instead of guessed reward formulas or transaction totals. The chart gains Recent, 7D, 30D and All ranges and identifies actual replay coverage.

This is **not** a claim that full history is available today. The public node prunes old account state. The original genesis export and a separate archive node have not been supplied or provisioned. No live server commands, cloud purchases, schema changes, node restarts or publishing were performed during preparation.

## Why an archive node

Blocks and transaction receipts alone do not expose all native ZCU balance movements. Internal contract calls, CREATE/CREATE2, SELFDESTRUCT, reverted execution, gas fees and consensus rewards must be accounted for. A clean full-sync archive node executes those rules and retains historical state. Enabling archive mode **on the existing pruned database does not recreate its missing state**; use a separate empty data directory and the verified original genesis, then sync the chain from the beginning.

The worker asks the native `callTracer` for touched accounts and queries their final `eth_getBalance` by canonical block hash. It does not sum trace values. The block miner is always included, even in empty blocks. This avoids hardcoding the observed reward amount and preserves failed-transaction fees and reverted transfers correctly.

Reviewed node source: `blockchainmint1/zcu-geth` commit `a877cbb27062ff7f42f8336075a911d1dc18ed4b`, including `eth/tracers/native/call.go`, `eth/tracers/api.go`, `core/state_processor.go` and `consensus/scrypt/consensus.go`. This source version returns one trace per transaction **in order, without txHash fields**. It rejects uncle blocks and credits the header coinbase during finalization. The operator/auditor must confirm that the archive binary matches the accepted chain rules. Unsupported DAO-style non-transaction balance mutations are rejected by the genesis validator.

## Prerequisites before any deployment

1. Third-party review of this change, and approval of the exact explorer/indexer and ZCU geth commits.
2. A separately provisioned, private ZCU archive node. Capacity, storage growth, synchronization time and cost require measurement; no unverified sizes or prices are promised. Do not put replay on the production public-node host. Do not publicly expose debug, admin or tracing methods.
3. The **original complete genesis JSON** exported from the real ZCU node, not a hand-written address list. Re-initialize it in a disposable data directory with the audited ZCU geth binary and verify the mainnet genesis hash. This proves that the allocation list belongs to the starting state; checking a few balances alone cannot prove that no premine accounts were omitted.
4. Clean archive sync from genesis, retaining all states. Verify old-block EIP-1898 balances and native `callTracer` with `reexec: 0`. The archive RPC must be reachable from the indexer container over a private, firewall-restricted connection. The hostname of the existing public node is explicitly refused by the worker; operators must also ensure a private alias is not pointing to that same node.
5. A validated database backup, sufficient indexer disk space, and deployment of a pinned approved commit through the existing runbook. The history profile is excluded from the normal `deploy.sh` service list.
6. Archive authentication is optional, never a substitute for isolation. Without a token, the RPC relies on private firewall-restricted connectivity. An authenticated archive proxy must use HTTPS and a private `BALANCE_ARCHIVE_RPC_TOKEN`; embedded URL credentials and redirects are refused. Verify proxy TLS and firewall rules on the real archive; do not expose tracing publicly.

## Prepared operator commands — ONLY after the prerequisites and audit

Use the **ZCU indexer server console**, not the production node console and not Lovable's editor. Docker Compose, Bash, Python 3, GNU coreutils, and the audited ZCU geth executable must already be installed. The original genesis file must already have been securely copied to `/opt/zcu-indexer/data/balance-history/genesis.json`. The approved code must already be deployed to `/opt/zcu-indexer` by the pinned-commit deployment procedure. No clone, pull or guessed binary download is included here.

Become root and enter the stack directory:

```bash
sudo -i
cd /opt/zcu-indexer
test -f .env
test -f data/balance-history/genesis.json
test -f verify-balance-genesis.sh
```

Verify genesis using the **actual installed path** you enter at the prompt. The script uses a disposable directory; it never opens the existing node data directory. Its geth-console invocation still requires real-binary verification before deployment because no ZCU binary is available in this preparation environment.

```bash
read -r -p "Full path of the audited ZCU geth executable: " BALANCE_GETH_BIN
export BALANCE_GETH_BIN
BALANCE_GENESIS_SHA256="$(bash ./verify-balance-genesis.sh ./data/balance-history/genesis.json)" || exit 1
export BALANCE_GENESIS_SHA256
```

Enter the **real private archive RPC URL** provided by your server operator. Do not enter the public node URL. The following saves these settings without printing the URL or existing passwords; it preserves all other settings and does not start anything:

```bash
read -r -s -p "Private archive RPC URL: " BALANCE_ARCHIVE_RPC_URL
printf '\n'
export BALANCE_ARCHIVE_RPC_URL
python3 - <<'PY'
import os
from pathlib import Path
from urllib.parse import urlparse
url = os.environ['BALANCE_ARCHIVE_RPC_URL']
p = urlparse(url)
if p.scheme not in ('http', 'https') or not p.hostname or p.hostname == 'node-zcu.honest.money':
    raise SystemExit('A separate private archive RPC URL is required')
digest = os.environ['BALANCE_GENESIS_SHA256']
if len(digest) != 64 or any(c not in '0123456789abcdef' for c in digest):
    raise SystemExit('Genesis verification digest is invalid')
if '\n' in url or '\r' in url or "'" in url:
    raise SystemExit('Archive URL contains unsupported configuration characters')
path = Path('.env')
lines = path.read_text().splitlines()
keys = ('BALANCE_ARCHIVE_RPC_URL', 'BALANCE_GENESIS_SHA256')
lines = [line for line in lines if not any(line.startswith(k + '=') for k in keys)]
lines.extend(["BALANCE_ARCHIVE_RPC_URL='" + url + "'", 'BALANCE_GENESIS_SHA256=' + digest])
path.write_text('\n'.join(lines) + '\n')
path.chmod(0o600)
print('Archive settings saved; no services were started.')
PY
```

Take a validated backup immediately before enabling history, then start only the optional history worker:

If your private archive proxy requires a bearer token, save it **before starting** with the following optional block in the same root console and stack directory. The proxy URL must already use HTTPS. Leave the token unset for network-only private RPC. This does not invent or create a credential: obtain the real token from the archive operator first.

```bash
read -r -s -p "Private HTTPS archive bearer token: " BALANCE_ARCHIVE_RPC_TOKEN
printf '\n'
export BALANCE_ARCHIVE_RPC_TOKEN
python3 - <<'PY'
import os
import re
from pathlib import Path
token = os.environ['BALANCE_ARCHIVE_RPC_TOKEN']
if not token or len(token) > 4096 or not re.fullmatch(r'[A-Za-z0-9._~+/\-]+=*', token):
    raise SystemExit('A bounded standard bearer token is required')
path = Path('.env')
lines = [line for line in path.read_text().splitlines() if not line.startswith('BALANCE_ARCHIVE_RPC_TOKEN=')]
# Standard bearer-token characters contain no dotenv quotes or interpolation characters.
lines.append("BALANCE_ARCHIVE_RPC_TOKEN='" + token + "'")
path.write_text('\n'.join(lines) + '\n')
path.chmod(0o600)
print('Private archive token saved; no services were started.')
PY
unset BALANCE_ARCHIVE_RPC_TOKEN
```

```bash
STACK_DIR=/opt/zcu-indexer bash ./backup.sh
docker compose --profile balance-history up -d --build balance-history
docker compose --profile balance-history logs --tail=40 balance-history
```

Pause replay without touching the node, API or regular indexer:

```bash
docker compose --profile balance-history stop balance-history
```

Check progress without passwords or private URLs appearing in output:

```bash
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT number,timestamp FROM balance_history_blocks ORDER BY number DESC LIMIT 1;"'
```

## Integrity and resource limits

- One worker owns a session advisory lock; one block at a time; 250 ms minimum pause between committed blocks and a 5-second pause after failure. No browser-triggered backfill and no server-function seeding.
- Lost database sessions cancel pending archive reads, are destroyed, and reconnect after a five-second backoff. A fresh session must reacquire the singleton lock and reread the committed checkpoint before any replay, including after an uncertain COMMIT response. Connection waits and ordinary database queries retain five-second client bounds; ordinary SQL/lock timeouts keep the safe block retry behavior. Schema initialization alone has a 65-second total client wait, 60-second per-statement PostgreSQL limit and five-second lock limit, in one atomic transaction under the singleton lock. Transaction-local limits reset after successful setup. Any setup failure destroys the session, rolls back uncommitted setup and exits for operator review; `SCHEMA_SETUP_TIMEOUT` distinguishes budget/lock exhaustion from `SCHEMA_SETUP_FAILED`, without exposing SQL or credentials. These failures never enter the ordinary reconnect loop, including a concurrent socket loss. A large canonical index may exceed these bounds: review a separate migration procedure rather than automatically raising limits or using concurrent DDL inside this transaction. The profile retains `restart: "no"`: host reboot or process exit still requires an explicit operator start; internal session recovery does not change that policy.
- Complete trace count and valid nested call frames are required. Tracer failures, missing archival balances, changed parents, wrong genesis, unsupported uncle rules or canonical changes pause replay without committing partial progress.
- Maximum 4,096 touched/genesis accounts, 8,192 call frames, 16 MiB RPC responses and 32 balances per batch. `BALANCE_REPLAY_NETWORK_MS` defaults to 30,000 ms and accepts only 30,000–300,000 ms (a hard five-minute cap). It is ONE cumulative budget across block fetch, tracing, all balance batches and the canonical recheck, not fresh time per batch; the tracer retains its 15-second per-transaction limit. Keep the default until measured archive timings justify a reviewed change. Network expiry is classified as `NETWORK_DEADLINE_EXCEEDED`, not a generic database outage; logs show phase timings, elapsed/budget milliseconds and consecutive attempts, with `stalled=true` from the third pause at the same height. Successful commits reset the counter. These are sanitized logs, not an external paging integration. The private archive node must also have its own admission/resource restrictions: the tracer may internally run several transactions concurrently.
- Worker container: 512 MiB memory, 256 MiB JS heap, one CPU and 64 process limit; no host ports, read-only filesystem and read-only genesis mount. Archive-node capacity is separate and remains unprovisioned.
- Each block and its changed balances commit in one transaction. Composite canonical block/hash foreign keys protect fork identity and cascade removal on canonical rollback. All touched accounts are queried, but only new or changed balances are stored. Values are bulk-inserted rather than one query per address; four data statements have 2-second individual limits, lock waits have a 500 ms limit, and idle transactions terminate after 10 seconds. No remote calls occur while canonical locks are held. Local independent-connection session-loss and lock-exclusivity tests are complete; representative-volume rollback/replay contention still needs acceptance testing. The current richlist balance refresh is not modified.
- A block-leading values index supports cascade deletion without removing the address-leading primary key. The schema/index is idempotent and created only by the opt-in worker. Before first activation the table is empty; an already-large populated history deployment requires a separately reviewed index-build procedure rather than assuming blocking startup DDL is safe.
- The separate genesis digest is checked on restart and written to every history checkpoint. Changing the export is refused while history exists. The operator must keep the verified original export alongside backups. The digest and listed-account comparisons are NOT proof that the allocation list is complete: independent initialization to the pinned genesis hash is a mandatory operator/auditor gate. Skipping that verification could falsely label an omitted premine account as zero. Genesis loading is bounded while streaming, before the whole file is allocated.
- History reads use a repeatable-read snapshot, a 5-second SQL statement timeout and at most 500 requested samples (explorer asks for 256). Timestamp samples carry forward the latest exact balance; they are never averages or invented transaction deltas.
- A missing value is zero **only within the verified, contiguous indexed history** for an account absent from genesis and never previously touched. Missing live-node samples still mean unavailable, never zero.
- Replay coverage is separate from ordinary indexer/node health. “Caught up” is relative to the chain index, not a claim that the live node is synchronized. All indexed browser responses are no-store to prevent cached fork balances. Live fallback has at most 32 samples and reports the actual recent window and original requested range. A sanitized paused-block/reason code distinguishes capacity/configuration problems from state/trace outages without logging private URLs or credentials. Limits are not claimed as consensus limits: legitimate oversized blocks require reviewed capacity changes before replay can resume.

## Acceptance before calling full history live

1. Archive has verified chain ID/genesis and old balances; trace tests cover contract creation, internal movement, reversion and SELFDESTRUCT.
2. Replay starts at block zero, catches up without skipped blocks, and restarts without duplicate effects.
3. Exact recent replay balances agree with direct canonical archive balances for the required reward address and several ordinary/contract accounts.
4. A controlled test-chain reorg removes orphan history, restores carry-forward values and resumes only on the replacement canonical chain.
5. Authenticated `/address/:addr/balance-history?window=all&limit=256` shows real coverage and no unbounded reads. The explorer returns indexed data for All/7D/30D, retains recent fallback during outage, and labels lag clearly.
6. Verify private tracing remains unreachable from the internet and that replay load does not affect production reads; verify backup recovery includes both canonical and balance-history tables.
7. Terminate disposable PostgreSQL sessions while idle, fetching and on either side of COMMIT. Verify prompt archive cancellation, singleton reacquisition, and replay from the persisted canonical checkpoint without duplicate effects. Independently test rollback/replay contention and representative-volume cascade performance.
8. Delay each remote phase and multiple consecutive balance batches. Verify cumulative deadline exhaustion never advances the checkpoint, includes the correct phase/reason, and reports repeated-height stalls. Measure the real archive before changing the deployment budget.
9. Use the audited ZCU binary and actual fork configuration to produce independent changed-account sets and exact closing balances for empty-block issuance, ordinary/reverted transaction fees, enabled base-fee burns, internal calls, CREATE/CREATE2 and SELFDESTRUCT (including self-beneficiary destruction). Pass that evidence to `assertExactReplayAcceptance` in `indexer/src/balance-history-acceptance.ts`; never derive the independent changed-account set from this worker's trace set. A universal `sum of deltas = reward + fees - burn` is WRONG because fees are payer-to-miner redistribution, not issuance; legacy destruction can also reduce supply. Even a corrected aggregate sum cannot detect omitted offsetting transfers. Genesis completeness remains independently verified by initialization to the pinned genesis hash.

## Audit-fix verification boundaries

### Independent balance-evidence generation plan — required before activation

The existing acceptance helper consumes independent evidence; it does not generate it. Provisioning must include a separately reviewed evidence producer under the audited ZCU geth commit and actual fork configuration. A JavaScript **transaction** tracer alone is insufficient: consensus/finalization rewards and non-transaction state changes occur outside its transaction frames.

1. In the isolated disposable/private acceptance environment, pin and record the original geth source commit, reviewed instrumentation patch, executable digest, genesis digest/hash and fork configuration. Compare instrumented and unmodified audited binaries on identical fixture chains; instrumentation must not change resulting state roots, receipts or block hashes. Do not instrument or restart the production node.
2. Evaluate a full block-processing harness that observes native account balance writes/deletions in StateDB through transaction execution **and consensus finalization**. Its candidate accounts must come from those state mutations, not `callTracer`, `touchedAccounts`, transaction-page addresses or worker output. Include reverted scopes as candidates, then compare final states so reverted-only mutations do not falsely count as changes. Explicitly cover account deletion, self-beneficiary SELFDESTRUCT, coinbase rewards and any fork-enabled non-transaction mutation. The auditor must verify complete mutation coverage against the pinned binary; no hook implementation is claimed delivered here.
3. For each fixture, capture exact before/after native balances for the independent candidate set at the parent and child canonical state roots. Define the changed-account set as **every** account whose exact integer wei balance differs; include transitions to zero and independently observed reward accounts. Never infer absent changes from matching aggregate supply. Record block number/hash/parent, state roots, before/after values and producer provenance in reviewable fixture artifacts.
4. The acceptance runner must validate producer provenance and bind artifacts to the exact worker block number/hash/parent, parent and child state roots, chain/genesis identity and fork configuration. Recompute the changed set from recorded exact before/after values; reject duplicate/invalid accounts, missing states and mismatched identity rather than trusting a supplied list. Feed that independently generated changed-account set and its exact closing balances to `assertExactReplayAcceptance`, alongside the worker's separately produced call traces/closing balances. Preserve the independent before values as supporting evidence. Require all independently changed accounts to be covered with exact matching closing balances; add deliberately omitted offsetting changes to prove the test fails even when aggregate deltas cancel. The current helper rejects an empty changed set: if the audited fork permits a block with no net balance changes, implement and audit a separate explicit zero-change acceptance path backed by independent complete-state evidence, never fabricate an account to bypass this gate.
5. Fixtures must cover genesis completeness (separate initialization gate), empty-block rewards, ordinary and reverted fees, enabled base-fee burns, internal calls, CREATE/CREATE2, SELFDESTRUCT including self-beneficiary destruction, and controlled reorgs. Record which forks actually enable each case; do not claim synthetic helper tests execute these monetary rules. Extend to representative real archived blocks before full replay acceptance. Run the actual worker/store and read back saved checkpoints and queryable balance history against the independent closing-state evidence, including transitions to zero and carry-forward values. On controlled canonical replacement, verify orphan rows disappear, checkpoints rewind through the canonical cascade, no orphan result remains queryable, and replacement-chain replay matches independently generated replacement states. The offline helper alone is not persistence or reorg acceptance.

**Release gate:** a reviewed producer and real audited-binary artifacts must exist and pass these checks before activation. They are not available in this sandbox; this is a concrete provisioning/acceptance plan, not a completed archive node or independent monetary validation. No universal reward-plus-fees equation is introduced.

See [the approved audit-fix report](BALANCE_HISTORY_AUDIT_FIXES.md) for the latest 87-test results, real PostgreSQL fault tests, Node 22 production-entrypoint smoke test and desktop/mobile evidence. The original preparation evidence below is retained as historical context, not the latest test count.

The persistence gate checks monotonic elapsed time as well as cancellation, so a delayed timer cannot authorize an overdue block. Network timing ends before the separately bounded database save. After an ambiguous save error, logs say the persisted checkpoint will be reread; they do not assert whether COMMIT succeeded.

The new exact-state acceptance helper and synthetic fixtures test coverage and exact comparisons, **not execution of ZCU monetary rules**. Audited-binary fixtures, complete archive replay, archive HTTPS/token provisioning, external notifications, real archive performance and production firewall checks remain prerequisites or future operational work. The chart now defaults to Recent; long ranges remain available with honest fallback/coverage labels. Compiler artifact caching is outside this targeted change.

## Preparation verification versus pending checks

Source-backed implementation, PostgreSQL-compatible regression tests and browser tests are performed locally. No archive replay or production backfill has been run; no original genesis export or ZCU executable is available here. The executable genesis-check script and future operator commands are prepared but cannot be claimed operationally verified. A third-party review and the above acceptance checks are mandatory before publishing or enabling the worker.

### Completed local evidence

- Full repository suite: **67 passed, 0 failed**, 182 assertions across 23 files. Includes replay allocations, reward-account touches, internal creation, selfdestruct, reverted calls, missing traces, canonical parent failures, sparse balances, zero transitions, rollback and replacement-fork replay, hash-pinned reordered RPC responses and bounded genesis-file loading.
- Both changed infrastructure packages passed TypeScript checks. Targeted lint and whitespace checks passed; preview build reported OK.
- Opt-in Compose profile parsed successfully: normal deployment does not start it, filesystem is read-only, and no worker ports are published.
- All six operator command blocks and the disposable genesis verifier passed Bash syntax checks; commands were **not executed** on any server.
- Browser verification on the real account at 1259×930 and 390×844: live balance curve, All/7D fallback warning, invalid-window rejection, no mobile page overflow and no page runtime errors.
- A separately identified indexed-response fixture verified the prepared indexed chart, partial-replay lag warning and 30D selection. This is UI evidence only, **not live archive/backfill evidence**.
- Read-only second review highlighted complete-genesis proof, per-account lock duration, oversized file allocation and indistinguishable stall reasons. The runbook explicitly retains complete-genesis proof as a mandatory external gate; writes were bulked with fixed query limits, export reads bounded during streaming, and paused-block reason codes added. Real independent-connection contention and actual geth executable verification remain acceptance work, not claimed completed.
