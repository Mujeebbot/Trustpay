import Link from "next/link";
export default function Dashboard() {
  const stats = [["Value escrowed", "350 XLM"], ["Active", "1"], ["Completed", "0"], ["Pending approvals", "1"], ["Disputed", "0"]];
  return (<div className="space-y-5">
    <h1 className="text-2xl font-bold">Dashboard (sample data)</h1>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">{stats.map(([k, v]) => <div key={k} className="card"><dt className="text-sm text-slate-400">{k}</dt><dd className="text-2xl">{v}</dd></div>)}</dl>
    <Link className="card block" href="/agreements/sample">Website redesign: 1 delivery awaiting approval</Link>
    <p className="text-slate-400">Recent transactions: none. Real hashes appear only after network confirmation.</p>
  </div>);
}
