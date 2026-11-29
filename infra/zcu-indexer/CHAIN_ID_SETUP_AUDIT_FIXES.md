# Chain identity and replay schema setup — targeted audit fixes

## Approved scope

Correct the ZCU network identity, isolate bounded schema setup from ordinary replay queries, and specify independent balance-evidence generation. No live server, node, database, archive provisioning, purchase, publication or replay activation is included.

## Changes

- Mainnet remains decimal **90031273**, now correctly represented as **`0x55dc4a9`** in the browser-safe network constants and README. A regression checks both exact values and equivalence. The obsolete spelling remains only in the historical audit report that explicitly warns against it.
- Schema setup uses the already-locked replay session, one atomic transaction and a **65,000 ms cumulative client budget**, **60,000 ms PostgreSQL per-statement limit**, and **5,000 ms lock limit**. Limits are transaction-local; connection and ordinary replay query limits remain five seconds.
- BEGIN/settings, schema execution and COMMIT are separate queries sharing that single cumulative budget. COMMIT is never sent with schema DDL: PostgreSQL's driver client timeout does not itself cancel queued server SQL. A failed schema query therefore cannot proceed to a queued COMMIT. This property was verified by real database fault tests, not assumed from socket destruction.
- Any setup error becomes a fatal, redacted setup classification. The session is destroyed, pending uncommitted work rolls back, and the process exits for review even if the socket concurrently fails. Setup budget/lock exhaustion reports `SCHEMA_SETUP_TIMEOUT`; other setup errors report `SCHEMA_SETUP_FAILED`. No automatic setup reconnect loop or concurrent index migration was introduced.
- The independent acceptance plan now specifies pinned audited-binary StateDB mutation evidence encompassing transaction execution **and consensus finalization**, validated provenance/identity, independently recomputed before/after changed-account sets, exact wei comparisons, actual persisted/queryable history checks and canonical replacement evidence. Transaction tracing or a matching aggregate monetary formula is not accepted as an independent oracle.

## Verification boundaries

### Required checklist for subsequent auditor handoffs

- Run `bun run typecheck:infra` for all four independent server packages; passing Bun tests alone does not establish compilation.
- Include the command, outcome and exact reviewed commit in the handoff; do not describe an unrun check as passing.
- Run relevant setup/recovery regressions; use only a disposable localhost `zcu_replay_test` database for fault tests.
- Before deployment, confirm the pinned indexer image builds in a Docker-capable environment. If Docker is unavailable, explicitly report the image-build check as pending rather than substitute a test result.
- Preserve the cumulative driver timeout, separate transaction queries and fatal setup handling when correcting driver typings.

The D1 compile follow-up declares a local `TimedQuery` extending `pg.QueryConfig` with the runtime-supported `query_timeout` field. It uses a checked variable, not an unchecked assertion or dependency-wide type override; the runtime query object and all timeout values remain unchanged.

The regression suite includes a real disposable PostgreSQL database named `zcu_replay_test` on localhost, never the production `DATABASE_URL`. New setup checks exercise a 5.2-second successful initialization despite an unchanged five-second ordinary-query bound; transaction-local timeout reset; production schema idempotency; statement timeout; cumulative client timeout over individually short statements; blocked locks; invalid SQL; and real backend termination during pending setup. They require a single fatal attempt, no committed partial DDL, and independent singleton-lock reacquisition. Existing connection-loss/ambiguous-save recovery tests remain intact.

The live public node returned `eth_chainId = 0x55dc4a9`. The running explorer's About page displayed `90031273 (0x55dc4a9)` with no browser runtime errors. Content-route metadata, including the dashboard, was inspected; unrelated presentation was not changed.

See the delivered auditor packet for the exact commit, final test counts and complete patch. Synthetic/local database tests are not audited-binary monetary evidence or a production-scale migration benchmark.

## Remaining activation gates

1. Third-party review of the exact new commit, pinned ZCU binary and any evidence instrumentation.
2. Original complete genesis independently initialized to the mainnet hash and a separately provisioned private archive node synced from genesis.
3. Implement and review the independent evidence producer and acceptance runner; generate real audited-binary artifacts, including state-root equivalence of instrumented/unmodified binaries and persistence/reorg checks. None is claimed delivered by this planning change.
4. Measure representative archive timings and populated-table index/rollback contention. If bounded startup cannot safely build the canonical index, use a separately reviewed migration procedure; never silently lift limits or insert concurrent DDL into this transaction.
5. Private archive TLS/authentication/firewall validation, tested backup and restore, pinned deployment acceptance, and explicit activation. The optional profile stays opt-in with `restart: "no"`; live services are untouched.
