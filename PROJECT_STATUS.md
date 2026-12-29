# Status: v2.3 (24 Dec 2026). Deadline: 29 Dec 2026
## Changed in v2.3 (CI fix only)
- Rust pin 1.91.0 -> 1.91.1 (`rust-toolchain.toml`, `Cargo.toml` rust-version, workflow). Stellar CLI 27.1.0 rejects 1.91.0; soroban-sdk 29.0.1 needs at least 1.91.0.
- Workflow installs 1.91.1 with `wasm32v1-none`, checks the two pins match, and tests with `--locked`.
- Contract source, tests, frontend code and rehearsal script unchanged.
## Tested locally
- `cargo test --locked` (packaged rustc 1.91.1): 17 passed, 0 failed.
- `stellar contract build` on 1.91.1: completed, 15,433 bytes, 16 exports. Non-standard: core/alloc built from source (`RUSTC_BOOTSTRAP`), so this only shows the CLI accepts the version.
- `npm test`: 18 passed. `npm run build`: compiled, type check passed. `npm audit`: 0 vulnerabilities.
## Not verified
- Standard WASM build and the fixed workflow (needs a GitHub run).
- Testnet deployment or rehearsal. Real Varial extension in a browser.
## Not complete
Wallet-to-contract integration. No contract is deployed.
