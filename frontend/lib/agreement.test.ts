import { describe, expect, it } from "vitest";
import { Keypair, rpc, xdr } from "@stellar/stellar-sdk";
import { buildTerms, createArgs, decodeAgreement, readAgreement, sha256, toDeadline, validateForm, type Form } from "./agreement";
import { encodeArgs } from "./escrow-tx";
import { FUNDED, PENDING } from "./fixtures";

const key = () => Keypair.random().publicKey();
const client = key();
const form: Form = { freelancer: key(), resolver: key(), backup: "", description: "Site", milestones: [{ name: "All", amount: "12.3456789", deadline: "2099-01-01" }] };
const now = Date.parse("2098-06-01");
const val = (h: string) => xdr.ScVal.fromXDR(Buffer.from(h, "hex"));
const ID = "CDZGPHV5ZNZTEQNKM3R4S375TG3DAOU7JXB6Y5NNLJ7SUEBB6OKMNQQA";

describe("agreement", () => {
  it("accepts a valid form", () => expect(validateForm(form, client, now)).toEqual([]));
  it("rejects conflicting addresses, amounts and dates", () => {
    expect(validateForm({ ...form, freelancer: client }, client, now).length).toBeGreaterThan(0);
    expect(validateForm({ ...form, resolver: form.freelancer }, client, now)).toHaveLength(1);
    expect(validateForm({ ...form, backup: form.resolver }, client, now)).toHaveLength(1);
    expect(validateForm({ ...form, milestones: [{ name: "a", amount: "1.00000001", deadline: "2097-01-01" }] }, client, now)).toHaveLength(2);
  });
  it("creates one milestone with exact stroops and the terms hash", async () => {
    const terms = buildTerms(form, client, ID);
    const args = await createArgs(form, client, terms);
    expect(args.inputs).toEqual([{ amount: 123456789n, deadline: BigInt(toDeadline("2099-01-01")) }]);
    expect(args.total).toBe(123456789n);
    expect(args.backup).toBeUndefined();
    expect(args.terms).toEqual(await sha256(terms));
    expect(encodeArgs("create", args)).toHaveLength(7);
  });
  it("sends several milestones with their sum", async () => {
    const two = { ...form, backup: key(), milestones: [...form.milestones, { name: "B", amount: "1", deadline: "2099-02-01" }] };
    const args = await createArgs(two, client, buildTerms(two, client, ID));
    expect([args.inputs.length, args.total, args.backup]).toEqual([2, 133456789n, two.backup]);
  });
  it("decodes what the contract returns", () => {
    const pending = decodeAgreement(val(PENDING));
    expect([pending.state, pending.backup, pending.total, pending.milestones.length, pending.milestones[0].step]).toEqual(["Pending", null, 500n, 1, "Unfunded"]);
    const funded = decodeAgreement(val(FUNDED));
    expect([funded.state, funded.milestones.length, funded.milestones[0].step]).toEqual(["Funded", 2, "Funded"]);
    expect(funded.client.startsWith("G") || funded.client.startsWith("C")).toBe(true);
  });
  it("reads through simulation and reports a missing agreement", async () => {
    const ok = { simulateTransaction: async () => ({ result: { retval: val(PENDING) }, _parsed: true }) as unknown as rpc.Api.SimulateTransactionResponse };
    expect((await readAgreement("1", ok, ID)).state).toBe("Pending");
    const missing = { simulateTransaction: async () => ({ error: "HostError: Error(Contract, #2)", _parsed: true }) as unknown as rpc.Api.SimulateTransactionResponse };
    await expect(readAgreement("9", missing, ID)).rejects.toThrow("not found");
  });
});
