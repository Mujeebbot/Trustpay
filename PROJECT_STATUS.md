# Status: v2.2 (24 Dec 2026). Deadline: 29 Dec 2026
## Done
Varial connection, disconnection, account display, Testnet warning; transaction flow module for all single-signer operations. Contract, CI workflow and rehearsal scripts are unchanged from v2.1.
## Tested locally (mocked wallet and network)
- `npm test`: 18 passed (6 wallet, 8 transaction, 4 form). `npm run build` with type check: compiled.
- `npm audit`: 0 vulnerabilities. Varial SDK's semver 7.8.4 is overridden to 7.8.6.
- Contract tests were not rerun (no contract change since v2.1: 17 passed).
## Not verified
Real Varial extension in a browser; any Testnet call; standard WASM build; the CI workflow result.
## Not complete: wallet-to-contract integration
No contract is deployed. No page sends a transaction. Agreement pages still show sample data.
## Next
CI and rehearsal pass, set contract ID, wire create/accept/fund screens.
