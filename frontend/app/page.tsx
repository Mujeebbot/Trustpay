import Link from "next/link";
import { Vault } from "@/components/Vault";
export default function Home() {
  return (<div className="space-y-8 py-8">
    <h1 className="max-w-2xl text-4xl font-bold sm:text-5xl">Secure payments. Verified delivery. Automated release.</h1>
    <p className="max-w-xl text-slate-300">A client locks payment before work starts. Each part is released when its delivery is approved.</p>
    <Link className="btn" href="/create">Create agreement</Link>
    <Vault />
  </div>);
}
