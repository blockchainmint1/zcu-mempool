# ZCU address balance chart — review handoff

## Scope

Adds a TXC-family red area chart between account statistics and transaction history. Two controls select 32 or 128 recent blocks; both are bounded to at most 32 exact balance samples. Includes mining rewards, fees and internal value changes because it reads account state rather than reconstructing from transaction rows. Also keeps the long balance value contained on mobile.

## Data limitation

The live ZCU node returned `missing trie node` for historical account state at block 32768. The indexer stores current refreshed balances, not balance snapshots. Consequently this change intentionally does not offer misleading 7D/30D/ALL controls or invent a history from loaded transactions. Long-term chart parity requires separately prepared and audited server-side snapshot storage or an archive-state source, and deployment. No server or infrastructure deployment was performed.

## Safety

- Address must be a 40-byte-hex-character EVM address (40 hexadecimal digits after 0x).
- `blocks` accepts only 32 or 128, default 128. Maximum 32 balance queries and 31 historical header queries, plus one latest header query, in three bounded RPC requests.
- EIP-1898 balance reads use canonical block hashes. Failed or pruned reads are omitted, never rendered as zero; the API includes missing sample counts and actual timestamps.
- Shared 12-second deadline and incoming cancellation are propagated through every node request. Cancellation returns 499; unavailability returns 503; errors are no-store. Incomplete samples also use no-store. Complete responses have a 60-second cache lifetime.
- Browser requests have a 15-second limit; queries refresh at most once per minute with no retry loops. Last-known data remains visible with a warning on failed refresh.
- All amounts remain decimal wei strings in the API and tooltip; floating-point conversion is confined to chart coordinates.
- Existing public-node/indexer architecture is preserved; no credentials, database migrations, compiler, wallet, authentication or deployment changes.

## Verification

- 12 passing tests across balance sampling, feed outage state and API validation modules; targeted lint and whitespace checks clean.
- Preview reported build OK.
- Live account `0xe3aa1b921b0865e4092eb2ce2672fcac3990bdfe`: 32 successful samples over blocks 68351–68478, no missing samples. Observed balances from 801362162981647750930928 to 828286565425091227931766 wei; values are observations, not fixed expectations.
- Playwright checked 1259×930 desktop and 390×844 mobile; live curve rendered, 32-block selection returned 200, existing transaction block navigation worked, no page runtime errors, no horizontal page overflow. Mobile long-balance containment was corrected after screenshot inspection.
- Invalid `blocks` values 100000, 0 and abc, and an invalid address returned 400; invalid range responses used no-store.

Third-party review remains required before publishing. This report is not a certification of live server security or long-term history availability.