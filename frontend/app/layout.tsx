import "./globals.css";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Wallet, WalletProvider } from "@/components/Wallet";
export const metadata = { title: "TrustPay", description: "Escrow on Stellar Testnet" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body><WalletProvider>
    <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-5 p-5">
      <Link href="/" className="mr-auto flex items-center gap-2 font-bold"><ShieldCheck className="text-emerald-400" />TrustPay</Link>
      <Link href="/dashboard">Dashboard</Link><Link href="/create">Create agreement</Link><Wallet />
    </nav>
    <p className="mx-auto max-w-5xl px-5 text-sm text-amber-300">Stellar Testnet only, with test XLM. Create, accept and deposit are available. Delivery and release screens are not built yet, so deposits cannot be released from this website.</p>
    <main className="mx-auto max-w-5xl p-5">{children}</main>
  </WalletProvider></body></html>);
}
