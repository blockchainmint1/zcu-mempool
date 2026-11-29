# Architecture Rules

- Historical ZCU analytics must read from the dedicated indexer API and degrade to bounded live-node samples, so explorer pages remain useful during indexer outages.
- Treat client-disconnected HTTP requests as cancellations rather than application failures, so navigation and refreshes cannot trigger the global error page.
- Keep feed outage transitions in a tested browser-safe state module, retain last-known values as stale, bound browser requests, and never invalidate other queries after failed polls; an unavailable node must not appear as an empty healthy chain.
- Commit only contiguous, parent-linked blocks with complete receipts; unknown node data never authorizes rollback, because outages must not corrupt history.
- Derive rollback address statistics from canonical transactions and miner touches, deduplicating self-transfers; repair existing integrity damage once under a migration lock.
- Run Solidity compilers in disposable workers inside a separate resource-limited container with a fixed admission gate and timeout; compilation must never block public read queries.
- End upload-specific socket timers before compiler execution; preserve the independent worker deadline and cancellation cleanup so slow valid compilation does not lose its HTTP connection.
- Share API input validation and force error responses to no-store; invalid quantities and temporary outages must not become cached healthy results.
- Cache Electrum headers by canonical block hash and bound socket queues, batches, subscriptions and node concurrency; public wallets must not generate unbounded node work.
- Electrum framing must count wire bytes, preserve split UTF-8, pause at dispatch high water and retain bounded chunk remainders; input and output backpressure share read state so valid pipelines are not disconnected at the ninth line.
- Key token-holder memoization on checkpoint fork identity with bounded eviction and failed-load removal; cached balances must survive neither reorgs nor failed scans.
- Deploy archived, pinned commits without automatic branch pulls, back up before integrity migrations, and install recurring renewal and backup jobs; live secrets and data must survive updates.
- Keep audit regression tests runnable with Bun and exclude infrastructure tests from emitted container code; CI checks the explorer and each independent server package.
- Keep the synced main branch directly writable and commit changes there without imposing pull-request approval barriers; preserve the owner's direct-update workflow.
- Reuse the shared explorer BlockTile for gas bands and confirmed blocks; gas bands describe sampled demand, not predicted EVM block inclusion, so TXC-family presentation cannot imply unsupported mining estimates.
- Expose history checkpoint lag separately from node health and tag analytics responses with their actual source/window; bounded fallback samples cannot claim historical coverage.
- Chart recent account balances from canonical hash-pinned node state, never reconstruct from transaction pages; rewards, internal transfers and fees make incomplete histories misleading. Bound to 32 samples and a shared request deadline, and keep pruned long-term history explicitly unavailable.
