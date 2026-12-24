import { sample } from "@/lib/escrow";
const look = { Released: "bg-emerald-500 text-emerald-950", Submitted: "bg-amber-300 text-amber-950", Funded: "bg-slate-700" };
export function Vault() {
  return (<figure className="card">
    <figcaption className="mb-3">{sample.title}</figcaption>
    <ol className="flex flex-col gap-1 sm:flex-row">
      {sample.milestones.map(m => (<li key={m.name} style={{ flexGrow: Number(m.amount) }} className={`rounded-md p-3 ${look[m.status]}`}>
        <b>{m.amount} XLM</b><br />{m.name}<br /><small>{m.status === "Funded" ? "Locked" : m.status}</small></li>))}
    </ol>
  </figure>);
}
