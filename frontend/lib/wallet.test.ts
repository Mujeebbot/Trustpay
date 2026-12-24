import { describe, expect, it } from "vitest";
import { Networks } from "@stellar/stellar-sdk";
import { connectWallet, disconnectWallet, restoreWallet, type WalletApi } from "./wallet";

const api = (over: object = {}) => ({
  isConnected: async () => ({ isConnected: true }), isAllowed: async () => ({ isAllowed: true }),
  requestAccess: async () => ({ address: "GA" }), getAddress: async () => ({ address: "GA" }),
  getNetworkDetails: async () => ({ networkPassphrase: Networks.TESTNET }), disconnect: async () => ({}), ...over,
}) as unknown as WalletApi;

describe("wallet", () => {
  it("connects on Testnet", async () => expect(await connectWallet(api())).toEqual({ kind: "connected", address: "GA", testnet: true }));
  it("flags another network", async () => expect(await connectWallet(api({ getNetworkDetails: async () => ({ networkPassphrase: Networks.PUBLIC }) }))).toMatchObject({ testnet: false }));
  it("detects no extension", async () => expect(await connectWallet(api({ isConnected: async () => ({ isConnected: false }) }))).toEqual({ kind: "missing" }));
  it("reports refusal", async () => expect(await connectWallet(api({ requestAccess: async () => ({ address: "", error: { message: "declined" } }) }))).toEqual({ kind: "error", message: "declined" }));
  it("does not restore without approval", async () => expect(await restoreWallet(api({ isAllowed: async () => ({ isAllowed: false }) }))).toEqual({ kind: "idle" }));
  it("disconnects", async () => expect(await disconnectWallet(api())).toEqual({ kind: "idle" }));
});
