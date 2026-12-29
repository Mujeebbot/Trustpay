"use client";
import { useRef, useState } from "react";
import { rpc, scValToNative } from "@stellar/stellar-sdk";
import { invoke, type Op, type Outcome, type Stage } from "../lib/escrow-tx";
import { rpcUrl, txLink } from "../lib/agreement";

const LABEL = { preparing: "Preparing…", signing: "Approve in Varial…", confirming: "Waiting for Testnet confirmation…" };

export function useTx() {
  const [stage, setStage] = useState<Stage | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [last, setLast] = useState<Op | null>(null);
  const lock = useRef(false); // one submission at a time, never an automatic retry
  const send = async (op: Op, args: Record<string, unknown>, address: string) => {
    if (lock.current) return null;
    lock.current = true; setLast(op); setOutcome(null); setStage("preparing");
    const result = await invoke(op, args, address, setStage);
    setStage(null); setOutcome(result); lock.current = false;
    return result;
  };
  /** Looks up an unconfirmed hash. Never resubmits. */
  const check = async () => {
    if (outcome?.status !== "unknown") return;
    try {
      const r = await new rpc.Server(rpcUrl()).getTransaction(outcome.hash);
      if (r.status === "SUCCESS") setOutcome({ status: "confirmed", hash: outcome.hash, value: r.returnValue && scValToNative(r.returnValue) });
      else if (r.status === "FAILED") setOutcome({ status: "failed", hash: outcome.hash, message: "The transaction failed on Testnet." });
    } catch { /* still unknown */ }
  };
  /** True while sending, unresolved or done: the button must stay off. */
  const blocked = stage !== null || outcome?.status === "unknown" || outcome?.status === "confirmed";
  return { stage, outcome, last, send, check, blocked };
}

export function TxStatus({ tx }: { tx: ReturnType<typeof useTx> }) {
  const o = tx.outcome;
  return (<div role="status" className="space-y-1 break-all">
    {tx.stage && <p className="text-amber-300">{LABEL[tx.stage]}</p>}
    {o?.status === "confirmed" && <p className="text-emerald-300">Confirmed on Testnet.</p>}
    {o && o.status !== "confirmed" && <p className="text-rose-300">{o.status === "unknown" ? o.message : `${o.status === "rejected" ? "Not signed" : "Failed"}: ${o.message}`}</p>}
    {o && "hash" in o && o.hash && <p>Transaction: <a className="underline" href={txLink(o.hash)} target="_blank" rel="noreferrer">{o.hash}</a></p>}
    {o?.status === "unknown" && <button type="button" className="underline" onClick={tx.check}>Check status</button>}
  </div>);
}
