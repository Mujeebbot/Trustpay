"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { WatchWalletChanges } from "@stellar/varial-sdk";
import { connectWallet, disconnectWallet, isTestnet, restoreWallet, type WalletState } from "../lib/wallet";

type Ctx = { w: WalletState; busy: boolean; connect(): void; disconnect(): void };
const WalletContext = createContext<Ctx>({ w: { kind: "idle" }, busy: false, connect() {}, disconnect() {} });
export const useWallet = () => useContext(WalletContext);
/** The connected Testnet address, or null. */
export const useAddress = () => { const { w } = useWallet(); return w.kind === "connected" && w.testnet ? w.address : null; };

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [w, setW] = useState<WalletState>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<WalletState>) => { setBusy(true); setW(await f()); setBusy(false); };
  useEffect(() => { void restoreWallet().then(setW); }, []);
  const connected = w.kind === "connected";
  useEffect(() => {
    if (!connected) return;
    const watcher = new WatchWalletChanges(3000);
    watcher.watch(({ address, networkPassphrase, error }) =>
      setW(error || !address ? { kind: "idle" } : { kind: "connected", address, testnet: isTestnet(networkPassphrase) }));
    return () => watcher.stop();
  }, [connected]);
  return <WalletContext.Provider value={{ w, busy, connect: () => run(connectWallet), disconnect: () => run(disconnectWallet) }}>{children}</WalletContext.Provider>;
}

export function Wallet() {
  const { w, busy, connect, disconnect } = useWallet();
  if (w.kind === "connected") return (
    <div className="flex items-center gap-2 text-sm">
      <span className={w.testnet ? "text-emerald-300" : "text-rose-300"}>{w.testnet ? "Testnet" : "Wrong network: switch to Testnet"}</span>
      <code title={w.address}>{w.address.slice(0, 4)}…{w.address.slice(-4)}</code>
      <button className="underline" disabled={busy} onClick={disconnect}>Disconnect</button>
    </div>);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button className="btn" disabled={busy} onClick={connect}>{busy ? "Waiting for Varial…" : "Connect wallet"}</button>
      <span role="status" className="text-amber-300">
        {w.kind === "missing" && <>Varial not found. <a className="underline" href="https://varialwallet.com" target="_blank" rel="noreferrer">Install it</a></>}
        {w.kind === "error" && w.message}
      </span>
    </div>);
}
