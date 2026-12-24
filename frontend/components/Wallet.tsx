"use client";
import { useEffect, useState } from "react";
import { WatchWalletChanges } from "@stellar/varial-sdk";
import { connectWallet, disconnectWallet, isTestnet, restoreWallet, type WalletState } from "../lib/wallet";

export function Wallet() {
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

  if (w.kind === "connected") return (
    <div className="flex items-center gap-2 text-sm">
      <span className={w.testnet ? "text-emerald-300" : "text-rose-300"}>{w.testnet ? "Testnet" : "Wrong network: switch to Testnet"}</span>
      <code title={w.address}>{w.address.slice(0, 4)}…{w.address.slice(-4)}</code>
      <button className="underline" disabled={busy} onClick={() => run(disconnectWallet)}>Disconnect</button>
    </div>);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button className="btn" disabled={busy} onClick={() => run(connectWallet)}>{busy ? "Waiting for Varial…" : "Connect wallet"}</button>
      <span role="status" className="text-amber-300">
        {w.kind === "missing" && <>Varial not found. <a className="underline" href="https://varialwallet.com" target="_blank" rel="noreferrer">Install it</a></>}
        {w.kind === "error" && w.message}
      </span>
    </div>);
}
