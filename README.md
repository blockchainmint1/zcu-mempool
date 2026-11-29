# ZCU mempool

Zero Chill Units explorer at https://mempool.zerochill.com, part of the
[Honest Money Ecosystem](https://honest.money).

The TanStack Start application reads live EVM state from
https://node-zcu.honest.money. Historical address activity, tokens, holders,
contract sources and block-time history use the independent PostgreSQL indexer.
Outages retain last-known feed data and show an explicit warning.

## Development and checks

Install Bun 1.4.4 and Node 22 before running:

```bash
bun install --frozen-lockfile
for dir in infra/zcu-indexer/indexer infra/zcu-indexer/api infra/txc-stack/indexer infra/txc-stack/electrum-shim; do
  bun install --cwd "$dir" --frozen-lockfile
done
bun run test
bun run lint
bun run typecheck
bun run typecheck:infra
bun run dev
```

CI runs regression tests, lint and type checks on direct main updates and pull
requests; it does not impose approval barriers on main.

## Deployment and operations

- Explorer changes reach production only after publishing in Lovable.
- Server changes require separate deployment; Git sync does not deploy Docker.
- [ZCU server setup and maintenance](infra/zcu-indexer/README.md)
- [Audit remediation and remaining operational work](infra/AUDIT_REMEDIATION.md)
- [TEXITcoin wallet stack](infra/txc-stack/README.md)

Keep `.env`, node credentials, API tokens, host identifiers and backups out of
the repository. Container dependencies are locked; deploy a reviewed commit
archive, not an automatically pulled moving branch. Node setup documentation:
https://zerochill.com/build and https://texitcoin.org/build.
