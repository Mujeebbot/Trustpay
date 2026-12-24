import { notFound } from "next/navigation";
import { Vault } from "@/components/Vault";
export default async function Agreement({ params }: { params: Promise<{ id: string }> }) {
  if ((await params).id !== "sample") notFound();
  return (<div className="space-y-4"><h1 className="text-2xl font-bold">Agreement details</h1><Vault />
    <p className="text-slate-400">Wallet addresses, evidence and actions appear once the wallet and contract are connected.</p></div>);
}
