# Status: v2.4 (24 Dec 2026). Deadline: 29 Dec 2026
## Changed
- `scripts/testnet-rehearsal.sh`: `--backup` is now passed as a JSON string.
- New `scripts/check-cli-args.py`, run by CI after the build.
- Contract and frontend code unchanged.
## Testnet so far: rehearsal NOT passed
Reported from the v2.3 GitHub run (not independently verified here):
- Contract `CCR35U6JXWZHGC6G3VARL566KXWVRRJHGQCOVDPWT65X5DEXN7IZGQQF`
- Deployment tx `da5fda2eac6044b6d2e886340909d41a3d01c15f051cd19736f546554b6ac4b4`
- Deployed WASM matched the build. It failed at `create`: no agreement, no deposit.
The next run deploys a new contract with a new ID.
## Tested locally
- `cargo test --locked`: 17 passed. `npm test`: 18 passed. `npm run build`: passed. `npm audit`: 0 vulnerabilities.
- WASM build: non-standard workaround only (standard library unavailable here).
- Argument check: failed with the reported error before the fix; passed after it.
## Not verified
Everything from `create` onward on Testnet, including `settle.mjs`; real Varial extension. Wallet-to-contract integration is not complete.
