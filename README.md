# TrustPay v2.5
Escrow on Stellar Testnet. The website can **create, accept and fund** agreements. Delivery, approval, refunds and disputes are not on the website yet. Use test XLM only.

Contract: `CDZGPHV5ZNZTEQNKM3R4S375TG3DAOU7JXB6Y5NNLJ7SUEBB6OKMNQQA`
XLM token: `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`

## First real test (desktop browser with Varial)
1. In Varial, on Testnet, make three accounts (client, freelancer, resolver). Fund client and freelancer with test XLM.
2. `npm run setup`, then `npm run dev`, open http://localhost:3000.
3. As client: connect, "Create agreement", enter the other two addresses, a description, 10 XLM and a future date. Approve in Varial. Note the ID and hash, copy the share link.
4. Switch to the freelancer account, open the link, press "Accept agreement".
5. Switch back to client, open the link, press "Deposit".
6. Open each transaction link and confirm it succeeded.

`npm run setup` creates `frontend/.env.local` from `frontend/.env.example`. If you already have one, check its values. On Vercel, set both `NEXT_PUBLIC_` variables before building.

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

## Website hosting
Vercel, Root Directory `frontend`.

Design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
