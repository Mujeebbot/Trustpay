"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { TxStatus, useTx } from "@/components/Tx";
import { useAddress } from "@/components/Wallet";
import { XLM_SAC, readAgreement, readToken, remember, saved, sha256, shareLink, type Agreement } from "@/lib/agreement";
import { formatUnits } from "@/lib/escrow";

type Load = { s: "loading" } | { s: "failed"; message: string } | { s: "ok"; a: Agreement; token: string };
type Terms = { description: string; milestones: { name: string }[] };

export default function Details() {
  const { id } = useParams<{ id: string }>();
  const address = useAddress();
  const tx = useTx();
  const [load, setLoad] = useState<Load>({ s: "loading" });
  const [terms, setTerms] = useState<{ text: string; data: Terms } | null>(null);

  const refresh = useCallback(async () => {
    try {
      if (!/^\d{1,15}$/.test(id)) throw new Error("Agreement IDs are numbers.");
      const [a, token] = await Promise.all([readAgreement(id), readToken()]);
      // Accept the description only if its hash matches the chain.
      const fromLink = window.location.hash.startsWith("#terms=") ? decodeURIComponent(window.location.hash.slice(7)) : "";
      let verified: { text: string; data: Terms } | null = null;
      for (const text of [fromLink, saved()[id]]) {
        if (text && !verified && (await sha256(text)).toString("hex") === a.terms) verified = { text, data: JSON.parse(text) };
      }
      setTerms(verified); remember(id, verified?.text);
      setLoad({ s: "ok", a, token });
    } catch (e) { setLoad({ s: "failed", message: e instanceof Error ? e.message : "Could not read the agreement." }); }
  }, [id]);
  useEffect(() => { void refresh(); }, [refresh]);
  const confirmed = tx.outcome?.status === "confirmed";
  useEffect(() => { if (confirmed) void refresh(); }, [confirmed, refresh]);

  if (load.s === "loading") return <p>Reading agreement {id} from Testnet…</p>;
  if (load.s === "failed") return (<div className="space-y-2"><p className="text-rose-300">{load.message}</p><button className="underline" onClick={() => { setLoad({ s: "loading" }); void refresh(); }}>Try reading again</button></div>);
  const { a, token } = load;
  const xlm = token === XLM_SAC;
  const expired = a.milestones.some(m => m.deadline * 1000 <= Date.now());
  const action = a.state === "Pending" && address === a.freelancer ? "accept" : a.state === "Accepted" && address === a.client ? "fund" : null;
  const run = () => { if (address && action) void tx.send(action, action === "fund" ? { id: BigInt(id), amount: a.total } : { id: BigInt(id) }, address); };

  return (<div className="space-y-4">
    <h1 className="text-2xl font-bold">Agreement {id}: {a.state}</h1>
    <dl className="card space-y-2 break-all">
      {[["Client", a.client], ["Freelancer", a.freelancer], ["Resolver", a.resolver], ["Backup resolver", a.backup ?? "None"],
        ["Total", `${formatUnits(a.total)} XLM (${a.total} stroops)`], ["Token contract", token], ["Terms hash", a.terms]].map(([k, v]) =>
        <div key={k}><dt className="text-sm text-slate-400">{k}</dt><dd>{v}</dd></div>)}
    </dl>
    {terms ? <div className="card"><p className="text-sm text-emerald-300">Description matches the on-chain hash</p><p className="whitespace-pre-wrap">{terms.data.description}</p></div>
      : <p className="text-amber-300">Description unavailable or not matching the on-chain hash. Ask the client for the agreement link before accepting.</p>}
    <ol className="space-y-2">{a.milestones.map((m, i) => (<li key={i} className="card">
      <b>{formatUnits(m.amount)} XLM</b> · {terms?.data.milestones[i]?.name ?? `Payment ${i + 1}`} · {m.step}
      <br /><small>Due {new Date(m.deadline * 1000).toUTCString()}</small></li>))}</ol>
    {!xlm && <p className="text-rose-300">This contract does not use the expected XLM token. Do not deposit.</p>}
    {action && <button className="btn disabled:opacity-50" disabled={(tx.blocked && !(confirmed && tx.last !== action)) || !xlm || expired || !terms} onClick={run}>
      {action === "accept" ? "Accept agreement" : `Deposit ${formatUnits(a.total)} XLM`}</button>}
    {action && expired && <p className="text-rose-300">A deadline has passed, so this agreement can no longer be funded.</p>}
    {!action && a.state === "Pending" && <p>Waiting for the freelancer. To accept, connect the freelancer address above.</p>}
    {!action && a.state === "Accepted" && <p>Waiting for the client to deposit.</p>}
    <TxStatus tx={tx} />
    {terms && <label className="block">Share link<input className="field" readOnly value={shareLink(window.location.origin, id, terms.text)} /></label>}
  </div>);
}
