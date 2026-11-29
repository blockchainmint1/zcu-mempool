# Confirmed audit follow-ups — reviewer handoff

## Scope and decisions

Owner approved all confirmed follow-ups from the uploaded audit on November 29, 2026. No publishing, server deployment, branch-protection changes, credential changes, or live database migrations were performed. This change builds on README revision `44db563` and UI revision `bfa0962`.

| Audit item | Implementation | Evidence |
| --- | --- | --- |
| R1 | Testable compiler HTTP server separates upload timers from worker execution. Upload inactivity 10 s; absolute upload 15 s; compilation 60 s; authentication and one-job gate retained. Workers terminate before admission release, including cancellation/errors. | Actual HTTP 11-second silent worker completes; concurrent request 429; 65-second job rejected at 60 s; real Solidity bytecode returned through HTTP. Node 22 separately verified the 11-second case. |
| R2 | Raw-byte LF framing, complete-frame UTF-8 decode, eight admitted lines including active work, bounded retained remainder, pause/resume. 2 MiB line and 4 MiB retained input limits. Output checks prospective encoded bytes plus existing buffered bytes against 2 MiB; waits for drain and destroys stalled writes after 30 s. Disconnect drops pending work and later batch groups avoid starting node calls. | 100 pipelined real TCP requests return in order, no ninth-line disconnect, one active line handler. Split UTF-8, oversize input, aggregate overflow, overlapping input/output pressure, malformed UTF-8 and disconnect covered. Node 22 separately verified 100 ordered replies. |
| R3 | Cheap authenticated indexer `/status` reads checkpoint only; public explorer status projects safe height/lag/freshness fields. Site-wide history warning is separate from live chain status. Transitional `/stats` fallback supports the currently deployed old indexer with a total eight-second indexer budget. | Live checkpoint 68,477 matched live tip 68,477. Separate synthetic 70-block lag displayed a history warning while the live node indicator stayed healthy. |
| R4 | Read-only impact count before migration deletion reports affected blocks/transactions and planned rewind. Existing backup and migration lock rules remain. | PGlite impact test counts two affected blocks and three transactions without changing any rows. No live repair was run. |
| R5 | Missing-token startup log explicitly says protected requests are denied. | Authorization code is unchanged and still fails closed. |
| U1 | Exact decimal zero base fees select utilization for block tiles. Positive fees remain fees. Live seven-wei fees now display `<0.0001 gwei`, not a false zero. | Exact zero/nonzero calculations tested; zero-fee fixture displays 50% gas utilization; live tiny fee visibly corrected. |
| U2 | Feed estimate labels its 15 recent blocks; network estimate labels actual interval count; block-time metrics label returned window. | Live browser checks show all distinct sample labels. |
| U3 | Fallback returns `window=blocks`, `requestedWindow`, `source=live-node`, `fallback=true`; cache shortened to 60 s for fallback. Historical indexed response adds `source=indexer`, `fallback=false`. Missing-height pairs excluded. | Live 7D/1D requests render recent-block labels with 119 intervals. Separate indexed fixture preserves 7D labels without fallback messaging. |
| U4 | Singular transaction sample wording; no extra per-tile receipt fetching. | Live one-transaction pool rendered singular wording. |

## Checks performed

- `bun test`: **52 passed, 0 failed**, 19 files, 134 assertions, approximately 75 seconds.
- All four infrastructure package type checks passed.
- Full repository lint: zero errors, six existing nonblocking UI Fast Refresh warnings.
- Preview build log: build OK after edits.
- Node 22 checked compiled compiler/pipeline modules over actual HTTP/TCP transports.
- Browser checks: live dashboard, block-detail navigation, small positive fee, documented status endpoint, desktop and 390-pixel mobile displays; no runtime errors or page-wide overflow in checked states.
- Read-only live endpoint checks confirmed fallback source/window and a caught-up checkpoint; fixtures were explicitly separated from live observations.
- All content routes retain unique page metadata; mempool parent remains an Outlet-only layout.

## Deliberate limits and release requirements

- Third-party review is required for this new commit before publishing or server deployment; approval of `bfa0962` is not approval of these new changes.
- Protocol tests do not verify an actual iOS wallet send. Test the wallet against the deployed reviewed revision before retiring existing service paths.
- Compilation timing tests use deterministic delayed workers to prove HTTP timeout behavior; the real compiler HTTP test uses the installed Solidity compiler. They do not prove remote release-download latency, Docker memory enforcement, or successful live contract-source publication.
- Larger single responses/combined pending output now fail closed at 2 MiB. Review legitimate large transaction/batch responses during wallet deployment; this is intentionally bounded rather than unbounded buffering.
- Per-client input bytes are bounded, but no new aggregate server-wide byte budget or per-user rate limiter was added. Existing client, batch, node, subscription and container limits remain.
- R3 is resolved through checkpoint visibility, not email/phone paging or guessed stall timeouts. Remote alert delivery requires an approved destination and operational thresholds if requested later.
- The new cheap status endpoint requires server deployment; old deployed versions temporarily use their existing statistics endpoint. No deployment happened here.
- Live 7D history still fell back to recent node intervals during this check. Deploy the reviewed indexer to enable the existing historical endpoint.
- Optional compiler caching was not introduced; compiled workers remain disposable. Main remains directly writable.
- Off-server backup destination/IAM access and EBS snapshots remain pending operational work. No live data or secrets were touched.

The shareable handoff contains the exact final commit ID and complete committed patch.