# Roadmap

## Retire scan.zerochill.com

- [x] Compare scan.zerochill.com pages and API against this explorer (Bobby shut the old site down during the check, Dec 10; its app answers 502).
- [x] Add an Etherscan-style read API at `/api` and forward old explorer page addresses to matching pages.
- [x] Compatibility changes published and audited (section 1H). Actual order: `26f23f7` was live on mempool.zerochill.com before the review arrived; the review found nothing unsafe.
- [x] scan.zerochill.com is connected to this project (Dec 10) and forwards to the primary domain mempool.zerochill.com; hosting sets that redirect. Old server stays stopped, not deleted.
- [ ] Audit and publish the 1G/1H follow-ups (real 404s, empty-list status, pruned-state answer, streamed form limit, archive package notes).
- [x] Both contracts verified only on the old site (PopAnchor 0x2a86…7428, ZCUAirHockey 0x4CdE…7e77) re-verified through this explorer from the saved source and settings.
- [ ] Not provided, decide only if a real caller needs them: Blockscout `/api/v2` feeds, GraphQL, internal transactions, supply/price/fee statistics, block-reward lookups, API-based source verification, CSV export, read/write contract screens.

## Approved D1 compile follow-up

- [x] Correct the local PostgreSQL query typing without changing runtime timeouts or safety checks.
- [x] Require infrastructure compilation evidence and explicit image-build limitations in auditor handoffs.
- [x] Verify all four server packages and setup regressions; deliver a committed auditor packet without changing live servers.

## Approved chain identity and replay setup follow-ups

- [x] Correct decimal/hexadecimal network identity and add a regression.
- [x] Isolate bounded schema setup from ordinary replay queries; test slow setup and terminating timeout against disposable PostgreSQL.
- [x] Document independent audited-binary balance evidence generation, including finalization.
- [x] Verify changes and deliver a committed auditor packet; leave live servers and replay activation untouched.

## Approved balance-history audit fixes

- [x] Recover lost database sessions with singleton-lock reacquisition and persisted checkpoint reads.
- [x] Add bounded replay deadlines, phase timing and repeated-height stall reporting.
- [x] Add rollback-supporting index and optional private archive bearer authentication.
- [x] Default the chart to Recent and correct chain-specific balance acceptance checks.
- [x] Run regression/browser verification and deliver a committed auditor handoff; do not activate or deploy replay.

## Full balance-history preparation

- [x] Locate and independently verify the original ZCU genesis export from the official installer; no separate Bobby-supplied copy is needed.
- [x] Prepare the separate authenticated-peer archive server, private RPC access, validation checks and exact operator commands without activating replay.
- [ ] Launch and acceptance-test the archive server after third-party review and explicit AWS capacity approval (no host or purchase has been made).
- [x] Prepare an isolated archive-state replay worker with complete account-touch discovery, exact closing balances, contiguous checkpoints and reorg-safe recovery.
- [x] Prepare authenticated indexed history reads and TXC-style date ranges with honest replay coverage and recent-node fallback.
- [x] Add regression coverage and an operator/auditor handoff; do not deploy or publish.
- [ ] Replay and verify the full chain (requires a separately provisioned ZCU archive node and audited deployment).

## Address balance chart

- [x] Add a TXC-family chart of exact, fork-safe recent ZCU account balances, including rewards.
- [x] Label the available dates honestly; do not reconstruct balances from incomplete transaction history.
- [x] Verify the real account on desktop/mobile, run regressions, and deliver the auditor handoff.
- [ ] Enable long-term balance history (preparation complete; requires verified original genesis, a separate private archive node, third-party audit and deployment).

## Confirmed audit follow-ups

- [x] R1: separate compiler upload timeout from the 60-second worker deadline; add HTTP regression coverage.
- [x] R2: bound Electrum pipelined requests with pause/resume backpressure and socket tests.
- [x] R3/R4/R5: expose history lag separately, report migration impact, and correct fail-closed auth wording.
- [x] U1/U2/U3/U4: zero-base-fee utilization, explicit sample windows, truthful fallback coverage, singular transaction label.
- [x] Verify 52 tests and live explorer flows, keep main directly writable, and deliver the auditor handoff.

## TXC visual comparison

- [x] Compare the current TXC dashboard, charts, block strips, and navigation.
- [x] Align ZCU presentation while retaining accurate EVM gas information and outage behavior.
- [x] Verify live desktop/mobile flows, run regression tests, and provide an auditor handoff with the commit ID.

- [x] Compare the TXC historical block-time chart and ZCU data sources.
- [x] Add indexed ZCU block-time history and explorer API access.
- [x] Add the ZCU dashboard chart with average, target, fastest, and slowest times.
- [x] Verify package checks, API behavior, and desktop/mobile rendering.
- [x] Verify outage handling: visible warning, retained data, bounded polling, and no blank dashboard.

## Full audit remediation

- [x] H1/H2/L4/L7/M2: contiguous block ingestion, complete receipts, confirmed reorgs, address-count repair, and active-balance priority.
- [x] H3/L5: isolated bounded contract compilation and verification compatibility.
- [x] H4/M1/M6/M7/L8/L9: TEXITcoin request safeguards, cache, rollback, confirmation heights, RPC access, and fatal errors.
- [x] M3/M8/L1/L6: token aggregation, safe API parameters, error caching, transfer amounts, and health protection.
- [x] M4/M5/M9: certificate renewal, backups, and pinned deployments.
- [x] L2/L3/L10: documentation, route metadata, test scripts, CI, and lint cleanup.
- [x] Run 34 regression tests, isolated compiler checks, browser checks, and dependency scans; commit changes directly to main.
- [ ] Deploy and verify on the ZCU and TEXITcoin servers (requires server access).
- [ ] Configure off-server backup destination and EBS snapshots (requires server role and approved destination).
- [x] Keep main directly writable; do not introduce pull-request or approval barriers.
