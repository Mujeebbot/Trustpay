import "./globals.css";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Wallet } from "@/components/Wallet";
export const metadata = { title: "TrustPay", description: "Escrow on Stellar Testnet" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>
    <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-5 p-5">
      <Link href="/" className="mr-auto flex items-center gap-2 font-bold"><ShieldCheck className="text-emerald-400" />TrustPay</Link>
      <Link href="/dashboard">Dashboard</Link><Link href="/create">Create agreement</Link><Wallet />
    </nav>
    <p className="mx-auto max-w-5xl px-5 text-sm text-amber-300">Testnet preview. You can connect Varial, but no contract is connected, so agreements cannot be sent.</p>
    <main className="mx-auto max-w-5xl p-5">{children}</main>
  </body></html>);
}
