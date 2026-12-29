# Status: v2.5 (29 Dec 2026, deadline day)
## Done
Website create (single and milestones), accept, deposit; on-chain reads of agreement and milestones; real dashboard. Contract unchanged.
## Testnet
Contract rehearsal reported passed by the project owner; contract `CDZGPHV5ZNZTEQNKM3R4S375TG3DAOU7JXB6Y5NNLJ7SUEBB6OKMNQQA` (not independently verified here).
## Tests run
- `npm test`: 25 passed (mocked wallet and RPC).
- `npm run build` with type check: passed. `npm audit`: 0 vulnerabilities.
- One-off headless Chromium run of the built site with a stand-in wallet and simulated RPC: create, accept and deposit completed, 3 sends, no page errors on accept and deposit; create page had no sideways overflow at 390 px.
- Contract tests not rerun (no contract change; last run 17 passed).
## NOT tested
Real Varial extension; any website transaction or read against Testnet.
## Limitations
- Deposits cannot be released, refunded or disputed from the website yet (CLI only).
- Description is lost if the link and browser storage are both lost. Anyone with the link can read it.
- A pending (unknown) transaction hash is not kept after a page reload. Check the account history before creating again.
- Accept is disabled once any deadline has passed, since funding would be impossible.
- Mutual settlement UI, Supabase, notifications, uploads and profile: not built.
## Next
Real Testnet run with Varial, then submit, approve, refund and dispute screens.
