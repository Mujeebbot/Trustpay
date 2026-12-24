"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatUnits, total, validate, type Milestone } from "@/lib/escrow";
const blank: Milestone = { name: "", amount: "", deadline: "" };
export default function Create() {
  const [freelancer, setFreelancer] = useState("");
  const [description, setDescription] = useState("");
  const [split, setSplit] = useState(false);
  const [rows, setRows] = useState<Milestone[]>([blank]);
  const [result, setResult] = useState<string[] | null>(null);
  const ms = split ? rows : rows.slice(0, 1);
  const set = (i: number, k: keyof Milestone, v: string) => { setRows(rows.map((r, j) => j === i ? { ...r, [k]: v } : r)); setResult(null); };
  return (<form className="max-w-2xl space-y-4" onSubmit={e => { e.preventDefault(); setResult(validate(freelancer, ms)); }}>
    <h1 className="text-2xl font-bold">Create agreement</h1>
    <label className="block">Freelancer wallet address<input className="field" value={freelancer} onChange={e => { setFreelancer(e.target.value); setResult(null); }} /></label>
    <label className="block">Project description<textarea className="field" required value={description} onChange={e => setDescription(e.target.value)} /></label>
    <label className="flex gap-2"><input type="checkbox" checked={split} onChange={e => { setSplit(e.target.checked); setResult(null); }} />Pay in milestones</label>
    {ms.map((r, i) => (<fieldset key={i} className="card grid gap-2 sm:grid-cols-3">
      <label>Name<input className="field" value={r.name} onChange={e => set(i, "name", e.target.value)} /></label>
      <label>Amount (XLM)<input className="field" inputMode="decimal" value={r.amount} onChange={e => set(i, "amount", e.target.value)} /></label>
      <label>Deadline<input className="field" type="date" value={r.deadline} onChange={e => set(i, "deadline", e.target.value)} /></label>
      {split && rows.length > 1 && <button type="button" className="flex gap-1 text-rose-300" onClick={() => { setRows(rows.filter((_, j) => j !== i)); setResult(null); }}><Trash2 size={18} />Remove</button>}
    </fieldset>))}
    {split && rows.length < 10 && <button type="button" className="flex gap-1 text-emerald-300" onClick={() => { setRows([...rows, blank]); setResult(null); }}><Plus />Add milestone</button>}
    <p className="text-xl">Total: {formatUnits(total(ms))} XLM</p>
    <button className="btn">Check agreement</button>
    <div role="status">{result && (result.length ? result.map(x => <p key={x} className="text-rose-300">{x}</p>) : <p className="text-emerald-300">Details are valid. Nothing was saved or sent; on-chain creation is not built yet.</p>)}</div>
  </form>);
}
