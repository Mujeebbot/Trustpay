"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAddress } from "@/components/Wallet";
import { readAgreement, saved, type Agreement } from "@/lib/agreement";
import { formatUnits } from "@/lib/escrow";

export default function Dashboard() {
  const router = useRouter();
  const address = useAddress();
  const [open, setOpen] = useState("");
  const [items, setItems] = useState<{ id: string; a: Agreement | null }[] | null>(null);
  useEffect(() => {
    void Promise.all(Object.keys(saved()).map(async id => ({ id, a: await readAgreement(id).catch(() => null) }))).then(setItems);
  }, []);
  const mine = (items ?? []).filter(x => x.a && (!address || x.a.client === address || x.a.freelancer === address));
  const held = mine.reduce((s, x) => s + (x.a!.state === "Funded" ? x.a!.milestones.filter(m => ["Funded", "Submitted", "Disputed"].includes(m.step)).reduce((t, m) => t + m.amount, 0n) : 0n), 0n);
  const unread = (items ?? []).filter(x => !x.a).length;
  return (<div className="space-y-5">
    <h1 className="text-2xl font-bold">Dashboard</h1>
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); if (/^\d+$/.test(open)) router.push(`/agreements/${open}`); }}>
      <label>Open an incoming agreement by ID<input className="field" inputMode="numeric" value={open} onChange={e => setOpen(e.target.value)} /></label>
      <button className="btn">Open</button>
    </form>
    {items === null ? <p>Reading from Testnet…</p> : <>
      <p>In escrow, for agreements opened in this browser: <b>{formatUnits(held)} XLM</b></p>
      {unread > 0 && <p className="text-rose-300">{unread} agreement(s) could not be read, so this list and total are incomplete.</p>}
      {mine.length === 0 && unread === 0 && <p className="text-slate-400">No agreements yet in this browser.</p>}
      {mine.map(({ id, a }) => <Link key={id} className="card block" href={`/agreements/${id}`}>Agreement {id} · {formatUnits(a!.total)} XLM · {a!.state}</Link>)}
    </>}
  </div>);
}
