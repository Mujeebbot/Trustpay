# Architecture
Next.js -> wallet (Varial, formerly Freighter) -> Stellar RPC -> escrow contract -> XLM Stellar Asset Contract.
Network: Testnet, passphrase `Test SDF Network ; September 2015`.
Token: `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (native XLM, derived with the Stellar SDK; amounts are in stroops, 7 decimals).

## Contract
No admin, no upgrade. The token is fixed at deployment. Each agreement names a resolver and optional backup; the freelancer accepts them by accepting.

| Action | Signer | Rule |
|---|---|---|
| create | client | 1-10 milestones, sum equals total, deadlines within 365 days |
| accept | freelancer | from Pending |
| cancel | either party | before funding |
| fund | client | exact total, once, before every deadline |
| submit | freelancer | once, at or before the deadline; stores an evidence hash |
| approve | client | Submitted milestone |
| claim_inactive | freelancer | more than 7 days after submission |
| claim_missed | client | never submitted, deadline passed |
| dispute | either party | Submitted, within 7 days |
| resolve | resolver; backup after more than 30 days | all to freelancer or all to client |
| settle | both parties | disputed milestone, any split they both sign |
| extend, get, get_milestone, get_token | anyone | storage upkeep and reading |

## States
Agreement: Pending, Accepted, Funded, Completed, Cancelled.
Milestone: Unfunded, Funded, Submitted, Disputed, Released, Refunded, Settled.
The spec's In Progress, Submitted, Disputed and Resolved are derived from milestones by the UI (history is in `changed` events). Approval and release are one transaction.
Single payment is one milestone.

## Storage lifetime
Each read or write of an agreement extends it and the contract instance toward the network maximum when under half remains; `extend` lets anyone do the same. A long-idle entry can still be archived. It must then be restored (a paid network operation); it is not lost, and its ID cannot be reused.

## Restoring archived data
Archived persistent and instance entries are kept by the network and can be restored by anyone who pays. Nothing here uses temporary storage.
1. Normal way (protocol 23+): invoke the contract. Simulation lists archived entries and the transaction restores them.
       stellar contract invoke --id CID --source-account NAME --network testnet --send=yes -- extend --id 1
2. Manual fallback, instance then code:
       stellar contract restore --id CID --source-account NAME --network testnet
       stellar contract restore --wasm-hash HASH --source-account NAME --network testnet
3. Manual fallback, agreement 1:
       stellar contract restore --id CID --key-xdr AAAAEAAAAAEAAAACAAAADwAAAAlBZ3JlZW1lbnQAAAAAAAAFAAAAAAAAAAE= --durability persistent --source-account NAME --network testnet
   For another ID: `echo '{"vec":[{"symbol":"Agreement"},{"u64":"2"}]}' | stellar xdr encode --type ScVal`
The escrowed XLM is recorded in the token contract's balance entry for this contract. A release or refund touches it, so simulation includes it if it was archived.
These commands have not been run against a network. The local archive test relies on the test host's emulation of automatic restoration.

## Signing note
`settle` needs authorization from both parties. The CLI cannot collect the second one, so `frontend/scripts/settle.mjs` uses the Stellar SDK. The web app will need a two-step signing flow.

## Trust and limits
- With no backup, or two unresponsive resolvers, disputed funds stay locked until both parties settle.
- The primary resolver can still act after the backup becomes eligible; the first decision wins.
- A freelancer can submit poor work: the client must dispute within 7 days or the freelancer may claim.
- There is no revision or resubmission step.
- `settle` needs two signatures on one transaction; the frontend must support that.
- Re-entrancy is disallowed by Soroban; state is also saved before transfers.
- Not audited.

## Wallet layer
- `frontend/lib/wallet.ts`: detect, connect, restore, disconnect, Testnet check (`@stellar/varial-sdk` 7.0.0).
- `frontend/components/Wallet.tsx`: header control; watches account and network changes.
- `frontend/lib/escrow-tx.ts`: `invoke(op, args, address)` simulates, checks wallet and network, asks Varial to sign, sends and waits. Results: confirmed, rejected, failed, unknown. Create and agreement pages call it.
- `frontend/lib/escrow-spec.ts`: contract interface from the WASM. Regenerate if the contract interface changes.
- `settle` is excluded: it needs a two-signer flow.

## Website integration (v2.5)
- `lib/agreement.ts`: validation, terms, argument building, read-only calls by simulation.
- Terms: the SHA-256 of a JSON text (description, milestone names, amounts, deadlines, parties, token, contract) is stored on chain. The text travels in the link's `#terms=` fragment and browser storage; it is shown only if the hash matches. Accept and deposit require a match.
- No indexer: incoming agreements are opened by link or ID. The dashboard lists only agreements opened in this browser.
- Dates mean 23:59:59 UTC.

## Next
Run the standard build and Testnet rehearsal, review the log, then wallet and frontend.
