"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { TxStatus, useTx } from "@/components/Tx";
import { useAddress } from "@/components/Wallet";
import { buildTerms, contractId, createArgs, remember, shareLink, validateForm } from "@/lib/agreement";
import { formatUnits, total, type Milestone } from "@/lib/escrow";

const blank: Milestone = { name: "", amount: "", deadline: "" };
export default function Create() {
  const address = useAddress();
  const tx = useTx();
  const [party, setParty] = useState({ freelancer: "", resolver: "", backup: "", description: "" });
  const [split, setSplit] = useState(false);
  const [rows, setRows] = useState<Milestone[]>([blank]);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState({ terms: "" });
  const ms = split ? rows : [{ ...rows[0], name: rows[0].name || "Full payment" }];
  const set = (i: number, k: keyof Milestone, v: string) => setRows(rows.map((r, j) => j === i ? { ...r, [k]: v } : r));
  const locked = tx.blocked;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address || locked) return;
    const form = { ...party, milestones: ms };
    const found = validateForm(form, address);
    setErrors(found);
    if (found.length) return;
    const terms = buildTerms(form, address);
    setDone({ terms });
    await tx.send("create", await createArgs(form, address, terms), address);
  };
  const id = tx.outcome?.status === "confirmed" && tx.outcome.value !== undefined ? String(tx.outcome.value) : null;
  useEffect(() => { if (id) remember(id, done.terms); }, [id, done.terms]);
  const input = (k: keyof typeof party, label: string) => (<label className="block">{label}
    <input className="field" value={party[k]} onChange={e => setParty({ ...party, [k]: e.target.value })} /></label>);

  return (<form className="max-w-2xl space-y-4" onSubmit={submit}>
    <h1 className="text-2xl font-bold">Create agreement</h1>
    <fieldset disabled={locked} className="space-y-4">
      {input("freelancer", "Freelancer wallet address")}
      {input("resolver", "Dispute resolver address (a third account)")}
      {input("backup", "Backup resolver address (optional)")}
      <label className="block">Project description<textarea className="field" value={party.description} onChange={e => setParty({ ...party, description: e.target.value })} /></label>
      <label className="flex gap-2"><input type="checkbox" checked={split} onChange={e => setSplit(e.target.checked)} />Pay in milestones</label>
      {(split ? rows : rows.slice(0, 1)).map((r, i) => (<div key={i} className="card grid gap-2 sm:grid-cols-3">
        {split && <label>Name<input className="field" value={r.name} onChange={e => set(i, "name", e.target.value)} /></label>}
        <label>Amount (XLM)<input className="field" inputMode="decimal" value={r.amount} onChange={e => set(i, "amount", e.target.value)} /></label>
        <label>Deadline (end of day, UTC)<input className="field" type="date" value={r.deadline} onChange={e => set(i, "deadline", e.target.value)} /></label>
        {split && rows.length > 1 && <button type="button" className="flex gap-1 text-rose-300" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={18} />Remove</button>}
      </div>))}
      {split && rows.length < 10 && <button type="button" className="flex gap-1 text-emerald-300" onClick={() => setRows([...rows, blank])}><Plus />Add milestone</button>}
    </fieldset>
    <p className="text-xl">Total: {formatUnits(total(ms))} XLM</p>
    <button className="btn disabled:opacity-50" disabled={!address || !contractId() || locked}>Create on Testnet</button>
    {!address && <p className="text-amber-300">Connect Varial on Testnet to continue.</p>}
    {!contractId() && <p className="text-rose-300">No contract is configured.</p>}
    {errors.map(x => <p key={x} className="text-rose-300">{x}</p>)}
    <TxStatus tx={tx} />
    {id && (<div className="card space-y-2">
      <p>Agreement ID: <b>{id}</b></p>
      <p>Send this link to the freelancer. It carries the description and milestone names, which are not stored on chain, so anyone with the link can read them.</p>
      <textarea className="field" readOnly rows={3} value={shareLink(window.location.origin, id, done.terms)} />
      <Link className="btn" href={`/agreements/${id}`}>Open agreement</Link>
    </div>)}
  </form>);
}
