# Audit remediation — ZCU and bundled TEXITcoin services

The audit was checked against the current repository. Source changes do not
deploy Docker services or change the host node configuration automatically.

## Addressed in code

| Findings | Remediation |
|---|---|
| H1 | Commit only the contiguous block prefix; require complete receipts belonging to those blocks and verify parent linkage before committing. |
| H2, L4 | Unknown node data cannot trigger rollback. Confirm a common ancestor first. Rebuild affected address counts and dates from canonical rows, counting self-transfers once. A one-time migration rewinds existing holes or incomplete receipt tails and repairs counts. |
| H3 | Compile in a separate verifier container: one admitted job, no retained queue, disposable compiler worker, 60-second compile deadline, 256 MB worker heap and 512 MB container memory limit. No unbounded compiler cache. |
| H4 | Wallet batches capped at 50 with eight concurrent handlers, bounded queued lines and subscriptions, socket backpressure and idle limits, and four concurrent node calls with at most 32 waiters. Hash-keyed persistent headers avoid repeated per-height node calls. |
| M1 | Enabled the six missing nginx cache zones and cache locks. POST requests retain nginx's default non-cacheable behavior. |
| M2 | Newly touched addresses reset balance freshness so they are prioritized. |
| M3 | Share bounded holder scan promises keyed on checkpoint fork hash, evict stale entries and remove failed loads. |
| M4 | Twice-daily certificate renewal with deploy-hook marker and nginx reload only after changed certificates. |
| M5 | Nightly full custom-format database dumps, archive validation, 30-day local retention and optional encrypted S3 upload; backup before integrity repair. |
| M6 | TEXITcoin RPC failures never trigger rollback; confirmation heights resolve from canonical block hashes, not indexer lag. |
| M7 | Bundled node config fails closed; `restrict-rpc.sh` derives actual live Docker subnets for the separate host config without inventing a network. Requires host-side application and a maintenance restart. |
| M8 | Shared bounded integer parsing, capped block IDs, future pagination clamped to live tip, and no-store error responses. Applied to sibling routes too. |
| M9 | Deploy reviewed commit archives without automatic main pulls; removed private host IDs and old public IP values from the runbook. Main remains directly writable as requested. |
| L1 | Token transfer metadata carries decimals/symbol; amounts use BigInt-aware formatting and token links open token pages. |
| L2 | Absolute copied commands, expanded API docs, current About/README and unique leaf-page metadata. |
| L3, L10 | Bun test scripts, independent server type checks, CI and formatting/substantive lint cleanup. Six existing UI Fast Refresh warnings are nonblocking. |
| L5 | Standard JSON supports inline multi-file sources, viaIR, linked-library settings and metadata options; mask only compiler-declared immutable ranges. Validate CBOR before excluding metadata. |
| L6 | Coalesced five-second database health probes and existing nginx protection applied to health. |
| L7 | Contract-code discovery finishes before opening the database transaction. |
| L8 | TEXITcoin redirect points to the existing production explorer. |
| L9 | Fatal Electrum exceptions terminate nonzero for Docker to restart. |

## Confirmed follow-up review (R1–R5, U1–U4)

- **R1:** upload reception retains 10-second inactivity and 15-second absolute limits; both upload-specific timers end before compilation. The independent 60-second worker deadline, one-job admission, authentication, and disposal remain. HTTP regression tests cover an 11-second silent job and the actual 60-second cutoff.
- **R2:** eight lines is now a dispatch high-water mark, not a disconnect threshold. Byte-framed input retains at most 4 MiB with a 2 MiB per-line cap, serial dispatch, pause/resume flow control, strict UTF-8, and cleanup on disconnect. Output has a 2 MiB combined buffer/frame cap and a 30-second stalled-write cutoff. Existing batch/subscription/node concurrency limits remain.
- **R3:** authenticated `/status` reads only the index checkpoint. Explorer `/api/v1/indexer-status` exposes safe checkpoint/lag values and a separate history warning on every page. Older deployed services fall back to `/stats` within an eight-second total indexer budget; newly deployed services avoid row-count scans. No guessed time threshold, external paging destination, or unsafe automatic rollback was added.
- **R4:** repair logs now report the rewind height, affected blocks and transactions before deletion. The backup-before-repair deployment requirement remains.
- **R5:** missing-token startup wording explicitly says protected requests are denied; authorization behavior is unchanged.
- **U1–U4:** zero base fees select tile utilization, estimate sample windows are explicit, live fallback returns `window=blocks` with source/requested-window metadata, and singular transaction counts are grammatical. Live validation additionally found a seven-wei base fee, previously rounded to zero; it now displays as less than 0.0001 gwei. Block-list fees are not fabricated or fetched with extra per-tile receipt work.

The optional compiler-build cache and branch-protection barriers were not added. Main remains directly writable. Follow-up code still requires independent review and separate server deployment; protocol tests do not prove real iOS wallet sends.

## Still requires operations or owner input

- Deploy these changes separately on the ZCU history box and the TEXITcoin API
  box. Publish the explorer independently. No server deployment was performed
  from the Lovable sandbox.
- Confirm the TEXITcoin host node config path and service before applying RPC
  subnet restrictions; do not run that script on the ZCU node or history box.
- Provide an approved private off-server backup destination and instance-role
  access. Existing S3 connection metadata identifies `minetxcdbexport` in
  `us-east-1`; it has not been designated for ZCU or configured here. Configure
  EBS snapshot schedules separately in AWS.
- Backend per-client edge rate limiting is a platform gap. No in-memory IP
  limiter was added to the explorer. Compiler capacity and container limits
  remove the shared-event-loop/unbounded-memory attack, but cannot guarantee
  fairness between anonymous submitters.
- GitHub branch-setting changes were declined, and main remains directly
  writable. No new pull-request or review requirements were introduced.
- Deep forks with no confirmed common ancestor inside the configured reorg
  window pause indexing rather than guessing; operator investigation is required.

## Validation and limits

Regression tests cover incomplete block batches/receipts, confirmed forks,
canonical address rollback counts/dates, active-balance priority, safe API
parameters and error caching, token precision, bounded wallet/node work,
holder-cache reorg invalidation, compiler capacity, real Solidity compilation,
immutable masking, standard JSON and maintenance schedule/reload behavior.

All 34 regression tests passed. The four independent infrastructure packages
compile and pass their type checks. Dependency audits found no advisories in
the explorer or any of the four server packages. Lint has zero errors and six
pre-existing nonblocking UI Fast Refresh warnings. Browser checks exercise desktop/mobile
dashboard, both invalid block paths, copied documentation commands and rejection
of a submission to a real address with no deployed contract code.

A real remote Solidity release also compiled successfully through the isolated
local compiler service: unauthorized callers received 401, a simultaneous
second job received 429, and capacity recovered after worker termination.
The live history service returned a healthy response and the live ZCU node
returned block height 68,458 during checks; this was recovery, not a deployment
performed here.

Successful live contract publication, real iOS wallet sends, Docker memory
enforcement, remote backup restoration and certificate renewal remain unverified
until server deployment. Compiler tests do not substitute for those live checks.