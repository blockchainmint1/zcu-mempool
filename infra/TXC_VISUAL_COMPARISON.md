# ZCU / TXC explorer comparison and audit handoff

## Reference and scope

Compared against the read-only TXC mempool snapshot at commit `4df3b45d` from project `a356bfa6-5f63-4466-b99d-f11202767549`. Changes are limited to ZCU explorer presentation and browser-safe display calculations. No node, indexer, schema, authentication, compiler, wallet, deployment, or server API changes were made.

## Differences addressed

| Area | Previous ZCU | Updated ZCU |
| --- | --- | --- |
| Dashboard | Centered explorer heading, separate full-width strips, four stats | TXC-family left-aligned heading and search, live status, charts, paired strips, five stats |
| Gas-price tiles | Six bands displayed even with five empty; count dominated the tile | Occupied bands only, gas price prominent, transaction count below, no glow, shared tile styling |
| Confirmed blocks | Separate inline tile styling | Shared family-style tile, real block links, gas and fee metrics preserved |
| Network chart | Available on mining, missing from dashboard | Restored to dashboard and accurately named Network difficulty |
| Mobile navigation | All navigation hidden below desktop | Scrollable navigation remains available at every tested width |
| Search | Long clipped placeholder, text submission button | Shorter placeholder, icon submission with accessible label, consistent design-system button |
| Outages | Txpool page could say caught up when data was unavailable | Explicit unavailable/stale messages; charts retain existing measurements during failed refreshes |

## Deliberate differences retained

- ZCU is EVM-based: gas prices remain in gwei, not TXC sat/vB.
- Gas bands describe sampled demand, not projected blocks or guaranteed inclusion order. No next-block or waiting-time predictions were introduced.
- No TXC price, USD values, Omni decoding, Texas mining claims, or TXC difficulty-retarget assumptions were copied.
- The existing ZCU token and contract-verification pages remain intact.
- TXC's explanatory panel and framed introductory section were not copied; the first screen remains focused on the explorer.

## Verification

- 13 tests passed across browser-safe gas-band, feed outage, API validation/body limits, and token-amount modules.
- Added concrete tests reproducing 97 sampled transactions occupying only the 40–100 gwei band, preserving open-ended bands and exact sampled percentages.
- Live chain verification: block 68,470 loaded through the actual block tile and through numeric search, with 97 transactions and 0.179932 ZCU fees collected.
- Tested chart window and network sample controls, and mobile Blocks navigation.
- Checked 1259×930, 1024×768, 768×1024 and 390×844 viewports: no page-wide overflow or browser runtime errors.
- Separate intercepted-response fixtures verified the uploaded 97-transaction scenario produces one occupied tile and a later HTTP 502 retains it with the outage warning. Fixtures were not used as evidence of live chain state.
- Content-route metadata inspection found page-specific metadata throughout; the mempool parent is an Outlet-only layout.

## Limits and operational observations

- The running indexer returned HTTP 404 for `/block-times?window=7d`; the existing bounded live-node fallback rendered the chart using 119 recent intervals. This does not verify a true seven-day indexed history. Prior server deployment work is still pending and was not broadened into this UI task.
- Live pending transactions were empty during checks; the populated display was tested with the explicitly labeled fixture.
- No production publish or server deployment was performed. Third-party security review is required before publishing.
- Previously pending server deployment, off-server backup destination, and EBS snapshot setup remain outside this task.

The downloadable auditor handoff includes the exact final commit ID and its full patch for review.