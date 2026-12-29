import { describe, expect, it, vi } from "vitest";
import { Account, Keypair, Networks, StrKey, xdr } from "@stellar/stellar-sdk";
import { encodeArgs, invoke, type Deps } from "./escrow-tx";

const me = Keypair.random().publicKey();
const other = () => Keypair.random().publicKey();
const bytes = Buffer.alloc(32, 1);

function deps(over: { server?: object; wallet?: object; contractId?: string } = {}) {
  const server = {
    getAccount: async () => new Account(me, "1"), prepareTransaction: async (t: unknown) => t,
    sendTransaction: vi.fn(async () => ({ status: "PENDING" })), pollTransaction: async () => ({ status: "SUCCESS" }), ...over.server,
  };
  const wallet = {
    getAddress: async () => ({ address: me }), getNetworkDetails: async () => ({ networkPassphrase: Networks.TESTNET }),
    signTransaction: async (x: string) => ({ signedTxXdr: x }), ...over.wallet,
  };
  return { server, all: { contractId: over.contractId ?? StrKey.encodeContract(bytes), server, wallet } as unknown as Deps };
}
const run = (d: Deps) => invoke("accept", { id: 1n }, me, undefined, d);

describe("escrow transactions", () => {
  it("encodes every operation from the contract interface", () => {
    const at = { id: 1n, index: 0 };
    const cases = [
      ["create", { client: me, freelancer: other(), resolver: other(), backup: undefined, terms: bytes, inputs: [{ amount: 5n, deadline: 9n }], total: 5n }],
      ["accept", { id: 1n }], ["cancel", { id: 1n, caller: me }], ["fund", { id: 1n, amount: 5n }],
      ["submit", { ...at, evidence: bytes }], ["approve", at], ["claim_inactive", at], ["claim_missed", at],
      ["dispute", { ...at, caller: me }], ["resolve", { ...at, caller: me, release: true }], ["extend", { id: 1n }],
    ] as const;
    for (const [op, args] of cases) expect(encodeArgs(op, args)).toHaveLength(Object.keys(args).length);
  });
  it("confirms only after network success", async () => expect((await run(deps().all)).status).toBe("confirmed"));
  it("returns the contract's return value, such as the new ID", async () => {
    const d = deps({ server: { pollTransaction: async () => ({ status: "SUCCESS", returnValue: xdr.ScVal.scvU64(7n as never) }) } });
    expect(await run(d.all)).toMatchObject({ status: "confirmed", value: 7n });
  });
  it("refuses without a contract", async () => expect((await run(deps({ contractId: "" }).all)).status).toBe("failed"));
  it("sends nothing on the wrong network", async () => {
    const d = deps({ wallet: { getNetworkDetails: async () => ({ networkPassphrase: Networks.PUBLIC }) } });
    expect((await run(d.all)).status).toBe("failed");
    expect(d.server.sendTransaction).not.toHaveBeenCalled();
  });
  it("sends nothing when signing is declined", async () => {
    const d = deps({ wallet: { signTransaction: async () => ({ signedTxXdr: "", error: { message: "declined" } }) } });
    expect((await run(d.all)).status).toBe("rejected");
    expect(d.server.sendTransaction).not.toHaveBeenCalled();
  });
  it("reports a failed transaction", async () => expect((await run(deps({ server: { pollTransaction: async () => ({ status: "FAILED" }) } }).all)).status).toBe("failed"));
  it("stays unknown while unconfirmed", async () => {
    expect((await run(deps({ server: { pollTransaction: async () => ({ status: "NOT_FOUND" }) } }).all)).status).toBe("unknown");
    expect((await run(deps({ server: { sendTransaction: async () => { throw new Error("offline"); } } }).all)).status).toBe("unknown");
  });
  it("stops if another account must authorize", async () => {
    const d = deps({ server: { prepareTransaction: async () => ({ operations: [{ auth: [{ credentials: { toXDR: () => "other" } }] }] }) } });
    expect((await run(d.all)).status).toBe("failed");
    expect(d.server.sendTransaction).not.toHaveBeenCalled();
  });
});
