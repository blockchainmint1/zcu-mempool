# Balance-history audit fixes — prepared, not activated

## Approved scope

Targets section 1C, B1–B5 and the B7 acceptance recommendation in the audit of `93dae1b023b9434fbb51b2200c6c94aaf071221c`. B6's harmless first zero-balance record remains unchanged. Compiler artifact caching and external paging delivery are not included. Main remains directly writable; no server deployment, schema activation, archive purchase, replay activation or publishing occurred.

## Changes and preserved safeguards

- **B1 — Database recovery:** a dedicated replay pool bounds connection/query waits to five seconds. Checked-out sessions have error listeners; session loss cancels remote reads, destroys the failed client, waits five seconds and reacquires the singleton advisory lock on a fresh session before rereading the persisted checkpoint. A competing lock owner cannot run replay or initialize schema. Uncertain COMMIT outcomes are resolved from saved canonical state, not guessed or blindly repeated. Normal SQL errors retain block retry behavior; configuration/schema failures do not silently reconnect forever.
- **B2 — Deadlines and stall diagnostics:** one configurable cumulative network budget defaults to 30,000 ms and is validated within 30,000–300,000 ms. All balance batches share it. The final persistence gate independently compares monotonic elapsed time, so delayed timer delivery cannot bypass expiry. Network timings freeze before the independently bounded database save. Logs classify `NETWORK_DEADLINE_EXCEEDED`, report sanitized phase durations, attempts and `stalled=true` from the third consecutive pause at one height. Successful commits reset stall accounting. No raw upstream errors, credentials or private endpoints are logged. Logs deliberately say the persisted checkpoint will be reread after an ambiguous failure, rather than asserting COMMIT did not happen.
- **B3 — Rollback indexing:** an idempotent block-leading index supports history-value cascade deletion while retaining the address-leading primary key. It is installed only by the opt-in worker. Building it on an already-large table remains a separately reviewed migration/performance task.
- **B4 — Optional archive authentication:** private HTTPS proxies may use a bounded standard bearer token from `BALANCE_ARCHIVE_RPC_TOKEN`. URL-embedded credentials are forbidden; token-bearing plaintext requests and redirects are rejected. Network-only private RPC remains supported without an Authorization header. HTTPS authentication does not replace private firewall/admission/resource restrictions. `.env.example`, Compose and the operator runbook are updated without storing real credentials.
- **B5 — Initial chart range:** address charts request Recent first; 7D/30D/All remain selectable and explicitly warn when the effective data is only recent live samples. No missing history is represented as full history.
- **B7 — Exact account acceptance:** an offline helper checks independently supplied changed accounts for trace coverage and exact closing balances. Synthetic regressions cover omitted offsetting changes, exact large values, miner/fee-payer coverage, creation and self-beneficiary destruction. This is not a reward formula or audited-binary execution test. Fees redistribute existing money and do not add net issuance; fork-specific burn/destruction rules matter. Complete independently generated state-diff evidence and audited ZCU execution remain mandatory.

## Verified evidence

- Full repository suite, with disposable PostgreSQL enabled: **87 passed, 0 failed, 277 assertions, 27 files**. The seven deadline tests were rerun after final formatting: all passed.
- Real PostgreSQL fault regression: independent connections terminate the replay session during idle state, a pending HTTP request, before COMMIT and after an actually completed COMMIT with a simulated lost acknowledgment. Recovery obtains a fresh singleton lock, resumes from the correct checkpoint and does not duplicate blocks. Both the session manager and real atomic store are exercised; COMMIT failure injection is explicitly synthetic.
- Additional **Node 22 production-entrypoint smoke test:** the actual replay worker was bundled only into a temporary test directory and run against a synthetic archive plus disposable PostgreSQL. It stored exact fixture balances 100/101/102 at checkpoints 0/1/2, recovered after its real database backend was terminated, and exited cleanly on SIGTERM. This verifies Node execution/session recovery, not actual ZCU replay or genesis completeness. No temporary diagnostic logging is present in repository code.
- PGlite regression verifies the new index definition/idempotency and existing canonical rollback, replacement-fork replay and sparse carry-forward behavior.
- RPC regressions verify optional bearer headers, HTTPS requirements, invalid/oversized token rejection, URL-credential rejection and a real redirect that never reaches its destination.
- Replay indexer TypeScript check passed; targeted lint and whitespace checks passed. Preview build log reports **build OK**.
- Playwright checked the real account `0xe3aa1b921b0865e4092eb2ce2672fcac3990bdfe` at **1259×930** and **390×844**. The first request uses `window=recent-blocks`, Recent is selected, 32 live samples render without the long-history warning, and selecting All returns HTTP 200 with the explicit recent fallback warning. No page runtime errors or horizontal overflow were observed.
- All **seven** copy/paste operator blocks pass Bash syntax checks; their embedded Python parses. These commands were not run on a live server. Compose parsing confirms the profile remains opt-in, `restart: "no"`, read-only and without published ports.
- Public `eth_chainId` returned **`0x55dc4a9`**, matching decimal **90031273**, the replay startup guard. The smoke fixture uses this verified identity; no chain configuration was changed. An older `0x55d4529` spelling is not equivalent and should not be used in archive acceptance.

## Regression command

Ordinary repository tests are `bun test`. The real-database fault test skips unless `ZCU_REPLAY_TEST_DATABASE_URL` is explicitly set to a **disposable localhost database named `zcu_replay_test`**. It never reads the application's `DATABASE_URL` or a managed/production database. Fault injection must never be directed at live data. Infrastructure tests remain excluded from emitted container code.

## Remaining release gates

1. Third-party review of the exact new commit and the pinned ZCU geth binary/configuration.
2. Separately provisioned private archive node, complete original genesis independently initialized to the pinned mainnet hash, and clean archive sync.
3. Real audited-binary state-diff/closing-balance fixtures covering issuance, enabled fork/burn rules, fees, reverts, internal transfers, creation and legacy destruction.
4. Representative archive timings to select the deployment budget; production-scale cascade/rollback contention and independent archive admission/resource verification.
5. Private archive HTTPS/token/firewall verification, validated backup/restore and pinned deployment acceptance before activation.

External notification delivery and compiler artifact caching remain separate follow-ups, not hidden requirements for this code to be saved. See [prepared operator instructions](BALANCE_HISTORY_PREPARATION.md).
