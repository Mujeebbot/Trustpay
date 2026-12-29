import { BASE_FEE, Contract, Networks, TransactionBuilder, contract, rpc, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";
import * as varial from "@stellar/varial-sdk";
import { ESCROW_SPEC } from "./escrow-spec";
import { isTestnet } from "./wallet";

/** `settle` is left out: it needs two signers and a separate flow. */
export type Op = "create" | "accept" | "cancel" | "fund" | "submit" | "approve" | "claim_inactive" | "claim_missed" | "dispute" | "resolve" | "extend";
export type Outcome =
  | { status: "confirmed"; hash: string; value?: unknown }
  | { status: "rejected" | "failed"; message: string; hash?: string }
  | { status: "unknown"; message: string; hash: string };
export type Stage = "preparing" | "signing" | "confirming";
export type Deps = {
  contractId: string;
  server: Pick<rpc.Server, "getAccount" | "prepareTransaction" | "sendTransaction" | "pollTransaction">;
  wallet: Pick<typeof varial, "getAddress" | "getNetworkDetails" | "signTransaction">;
};

export const defaultDeps = (): Deps => ({
  contractId: process.env.NEXT_PUBLIC_CONTRACT_ID ?? "",
  server: new rpc.Server(process.env.NEXT_PUBLIC_RPC_URL || "https://soroban-testnet.stellar.org"),
  wallet: varial,
});

export const encodeArgs = (op: Op, args: Record<string, unknown>) =>
  new contract.Spec(Buffer.from(ESCROW_SPEC, "base64") as never).funcArgsToScVals(op, args);

const text = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
const CONTRACT_ERRORS = ["The contract rejected these values.", "Agreement or item not found.", "This action is not allowed in the current state.",
  "It is too early for this action.", "The deadline or time window has passed.", "This account is not allowed to do that."];
export const explain = (message: string) => {
  const code = /Error\(Contract, #(\d+)\)/.exec(message);
  if (code) return CONTRACT_ERRORS[Number(code[1]) - 1] ?? message.slice(0, 200);
  return message.slice(0, 200);
};
const hex = (t: { hash(): Uint8Array }) => Buffer.from(t.hash()).toString("hex");
const sourceOnly = () => xdr.SorobanCredentials.sorobanCredentialsSourceAccount().toXDR("base64");

/** Simulate, sign in Varial, send, then wait for the network. "confirmed" only after SUCCESS. */
export async function invoke(op: Op, args: Record<string, unknown>, address: string,
  onStage: (s: Stage) => void = () => {}, deps: Deps = defaultDeps()): Promise<Outcome> {
  const fail = (message: string): Outcome => ({ status: "failed", message });
  if (!deps.contractId) return fail("No contract is deployed yet.");
  if ("caller" in args && args.caller !== address) return fail("The caller must be the connected account.");
  const walletProblem = async () => {
    const net = await deps.wallet.getNetworkDetails();
    if (net.error || !isTestnet(net.networkPassphrase)) return "Switch Varial to Testnet.";
    const now = await deps.wallet.getAddress();
    return now.address === address ? null : "The Varial account changed. Reconnect.";
  };
  let signed: Transaction;
  let hash: string;
  try {
    onStage("preparing");
    const problem = await walletProblem();
    if (problem) return fail(problem);
    const built = new TransactionBuilder(await deps.server.getAccount(address), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(new Contract(deps.contractId).call(op, ...encodeArgs(op, args)))
      .setTimeout(180).build();
    const ready = await deps.server.prepareTransaction(built);
    const auth = (ready.operations[0] as { auth?: xdr.SorobanAuthorizationEntry[] }).auth ?? [];
    if (auth.some(a => a.credentials.toXDR("base64") !== sourceOnly()))
      return fail("This action must be sent from the account that has to authorize it.");
    onStage("signing");
    const res = await deps.wallet.signTransaction(ready.toXDR(), { networkPassphrase: Networks.TESTNET, address });
    if (res.error || !res.signedTxXdr) return { status: "rejected", message: res.error?.message ?? "Nothing was signed." };
    signed = TransactionBuilder.fromXDR(res.signedTxXdr, Networks.TESTNET) as Transaction;
    hash = hex(signed);
    if (hash !== hex(ready)) return fail("The signed transaction differs from the prepared one. Nothing was sent.");
  } catch (e) { return fail(explain(text(e))); }

  // From here the network may have the transaction, so an error is "unknown", not "failed".
  const unknown: Outcome = { status: "unknown", hash, message: "Not confirmed yet. Check this hash before trying again." };
  try {
    onStage("confirming");
    const sent = await deps.server.sendTransaction(signed);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") return { status: "failed", hash, message: "The network did not accept it." };
    const done = await deps.server.pollTransaction(hash, { attempts: 30 });
    if (done.status === "SUCCESS") {
      let value: unknown;
      try { const v = (done as { returnValue?: xdr.ScVal }).returnValue; if (v) value = scValToNative(v); } catch { /* confirmed; value unreadable */ }
      return { status: "confirmed", hash, value };
    }
    return done.status === "FAILED" ? { status: "failed", hash, message: "The contract call failed on Testnet." } : unknown;
  } catch { return unknown; }
}
