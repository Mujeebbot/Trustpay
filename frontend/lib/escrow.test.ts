import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { formatUnits, toUnits, total, validate } from "./escrow";
const m = (amount: string) => ({ name: "A", amount, deadline: "2099-01-01" });
describe("escrow rules", () => {
  it("adds milestones exactly", () => expect(formatUnits(total([m("0.1"), m("0.2")]))).toBe("0.3"));
  it("rejects bad amounts", () => ["0", "-1", "abc", "1.00000001"].forEach(v => expect(toUnits(v)).toBeNull()));
  it("accepts a valid form", () => expect(validate(Keypair.random().publicKey(), [m("5")])).toEqual([]));
  it("rejects bad address and past deadline", () =>
    expect(validate("GABC", [{ ...m("5"), deadline: "2000-01-01" }])).toHaveLength(2));
});
