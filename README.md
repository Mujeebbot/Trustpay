# TrustPay v2.4
Escrow on Stellar Testnet. **The contract is written and tested locally. It is not deployed. The website can connect to Varial but sends no escrow transactions.**

## Website
Node.js 22, then `npm run setup`, `npm run dev`, open http://localhost:3000. Checks: `npm test`, `npm run build`, `npm audit --prefix frontend`.

## Contract
Versions: Rust 1.91.1 (not 1.91.0, which the Stellar CLI rejects) with target `wasm32v1-none` (pinned in `contracts/escrow/rust-toolchain.toml`, installed by rustup), Stellar CLI 27.1.0, soroban-sdk 29.0.1.

    cd contracts/escrow
    cargo test
    stellar contract build

## Argument check (offline)
After building the WASM: `python3 scripts/check-cli-args.py`. It runs the rehearsal commands through the real CLI and contract interface against a fake RPC. It checks parsing only, not contract behaviour or `settle.mjs`.

## Testnet rehearsal (not yet passed)
Note: `--backup` is optional in the contract, so the CLI wants JSON: `--backup '"G..."'`, or leave the flag out for no backup.
Easiest, no installs:
1. Create a GitHub repository and upload the contents of the `trustpay` folder, including the hidden `.github` folder (GitHub Desktop keeps it).
2. Open the Actions tab, choose `ci`, press "Run workflow".
3. Open the run and send its log to your reviewer. The `CONTRACT` line is the address; the last line must read PASS.

On your own Linux or macOS machine: install rustup and Stellar CLI 27.1.0, run `npm run setup`, build the contract, then `./scripts/testnet-rehearsal.sh`.

The script creates and funds test accounts, checks the XLM address, deploys with `-- --token CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`, compares the deployed code with the build, checks `get_token`, and runs the operations. It is the exact command reference. Keys are throwaway; do not reuse this deployment.
To fund an account by hand: `stellar keys generate NAME --network testnet --fund`.

### What each operation is checked by
create, accept, fund, submit, approve, dispute, resolve (release), settle, claim_missed, extend, get: run by the script, with final contract balance 0.
Not run by the script: cancel; resolve with refund; claim_inactive success (needs 7 real days); backup resolution (needs 30 real days). These are tested locally only.
To try them by hand, use `stellar contract invoke --id CID --source-account SIGNER --network testnet --`, then:
`cancel --id 1 --caller ADDR`, `claim_inactive --id 1 --index 0`, `resolve --id 1 --index 0 --caller ADDR --release false`. Check each with `get --id 1`.

## Wallet check (desktop browser)
1. Install Varial from https://varialwallet.com and switch it to Testnet.
2. Run the website, press "Connect wallet" and approve. You should see a shortened address and "Testnet".
3. Switch Varial to another network: a red warning should appear. Switch back.
4. Press "Disconnect", then reload: you should stay disconnected.

After a verified rehearsal, put `NEXT_PUBLIC_CONTRACT_ID` in `frontend/.env.local` (or Vercel settings).

## Website hosting
Vercel, Root Directory `frontend`.

Design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
