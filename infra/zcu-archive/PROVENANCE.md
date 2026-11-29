# Archive configuration provenance

Retrieved and reviewed on **2026-11-29** before any archive server was launched.

- Official network/build entry point: https://zerochill.com/build
- Official ecosystem node setup: https://core.honest.money/setup
- Official ZCU status and pinned source: https://core.honest.money/chains/zcu
- Node source: https://github.com/blockchainmint1/zcu-geth/tree/a877cbb27062ff7f42f8336075a911d1dc18ed4b
- Setup bundle used to extract the canonical network files: https://core.honest.money/assets/setup-COjewToK.js
- Setup bundle SHA-256: `f3937d17a213aae1fd6159cb0a74099ec69b02abbe449c0550d43fa716ea63be`
- Pretty-printed `config/genesis.json` SHA-256: `ca0c93c7e2777ef59b6fc3546c1c5f4ab917e856e6a0bc6a59e84e0bae3e0c8e`
- `config/node_cert.pem` SHA-256: `8cd9bffc15f93bd97d6f6a60fd504bc95fde9bdec02b5524dc9449ba0a2626dc`
- `config/root_public_key.pem` SHA-256: `40a3d7688556aaf5f8ba9f137eadce6f6d9a988abcf2e3081114fb64e5a8ad0f`

The certificate and root public key match the official installer byte-for-byte. They contain no private key. The certificate is valid from 2026-06-01 through 2036-05-29; OpenSSL successfully parsed both files. Its RSA signature was also verified directly over the certificate's TBS bytes using the published root public key (SHA-256 fingerprint `60c8da62f3eb4d0ded52a97679d773b13a6a84b89ae6a55104028abccd9e1daa`).

The genesis has chain ID **90031273**, an empty allocation, London enabled at block zero, and the required mining coinbase activated at block one. A locally built non-CGO binary from the exact pinned source initialized it in a disposable directory and returned the independently expected mainnet genesis hash:

`0x5955f084185288486e2917322958294b47e4a94156f4d02bbb918dfdadcd515a`

That proves the canonical starting-state identity. It does **not** prove a full archive sync, replay correctness, peer-certificate design safety, production build success, or monetary acceptance. The ordinary production installer uses Ubuntu build-essential and the official Go 1.21.13 archive with the checksum published at https://go.dev/dl/ (`502fc16d5910562461e6a6631fb6377de2322aad7304bf2bcd23500ba9dab4a7`). A real production-image/host build remains a deployment-acceptance step.

Current network instructions specify authenticated static peers, discovery disabled, and P2P TCP port **31347**. The older `zcu-geth` README's port `30347` example and the Zero Chill page's inline `0x55d4529` chain-ID comment were not copied. The verified values are **31347** and **`0x55dc4a9`** respectively.
