import { Networks } from "@stellar/stellar-sdk";
import * as varial from "@stellar/varial-sdk";

export type WalletApi = Pick<typeof varial, "isConnected" | "isAllowed" | "requestAccess" | "getAddress" | "getNetworkDetails" | "disconnect">;
export type WalletState =
  | { kind: "idle" } | { kind: "missing" }
  | { kind: "connected"; address: string; testnet: boolean }
  | { kind: "error"; message: string };

export const isTestnet = (passphrase: string) => passphrase === Networks.TESTNET;

async function read(api: WalletApi, address: string): Promise<WalletState> {
  const net = await api.getNetworkDetails();
  if (net.error) return { kind: "error", message: net.error.message };
  return { kind: "connected", address, testnet: isTestnet(net.networkPassphrase) };
}

/** Asks the user for access. */
export async function connectWallet(api: WalletApi = varial): Promise<WalletState> {
  try {
    if (!(await api.isConnected()).isConnected) return { kind: "missing" };
    const res = await api.requestAccess();
    if (res.error || !res.address) return { kind: "error", message: res.error?.message ?? "No account was shared." };
    return await read(api, res.address);
  } catch { return { kind: "error", message: "Could not reach Varial." }; }
}

/** Restores an earlier approval without opening a prompt. */
export async function restoreWallet(api: WalletApi = varial): Promise<WalletState> {
  try {
    if (!(await api.isConnected()).isConnected || !(await api.isAllowed()).isAllowed) return { kind: "idle" };
    const res = await api.getAddress();
    return res.address ? await read(api, res.address) : { kind: "idle" };
  } catch { return { kind: "idle" }; }
}

export async function disconnectWallet(api: WalletApi = varial): Promise<WalletState> {
  const failed: WalletState = { kind: "error", message: "Could not disconnect. Remove this site inside Varial." };
  try { return (await api.disconnect()).error ? failed : { kind: "idle" }; } catch { return failed; }
}
