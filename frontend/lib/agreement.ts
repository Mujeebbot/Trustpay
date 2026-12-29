import { Account, Contract, Keypair, Networks, StrKey, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { toUnits, total, type Milestone } from "./escrow";
import { explain } from "./escrow-tx";

export const XLM_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
export const contractId = () => process.env.NEXT_PUBLIC_CONTRACT_ID ?? "";
export const rpcUrl = () => process.env.NEXT_PUBLIC_RPC_URL || "https://soroban-testnet.stellar.org";
export const txLink = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

export type Form = { freelancer: string; resolver: string; backup: string; description: string; milestones: Milestone[] };

/** A chosen date means the end of that day, UTC. */
export const toDeadline = (date: string) => Math.floor(Date.parse(`${date}T23:59:59Z`) / 1000);

export function validateForm(f: Form, client: string, now = Date.now()): string[] {
  const errors: string[] = [];
  const [free, res, back] = [f.freelancer, f.resolver, f.backup].map(x => x.trim());
  const ok = (a: string) => StrKey.isValidEd25519PublicKey(a);
  if (!ok(free)) errors.push("Enter a valid freelancer address (starts with G).");
  if (!ok(res)) errors.push("Enter a valid resolver address.");
  if (back && !ok(back)) errors.push("The backup resolver address is not valid.");
  if (free === client) errors.push("The freelancer cannot be your own account.");
  if (res === client || res === free) errors.push("The resolver must be a third account.");
  if (back && [client, free, res].includes(back)) errors.push("The backup must differ from the client, freelancer and resolver.");
  if (!f.description.trim()) errors.push("Describe the work.");
  if (f.milestones.length < 1 || f.milestones.length > 10) errors.push("Use 1 to 10 payments.");
  f.milestones.forEach((m, i) => {
    const end = toDeadline(m.deadline) * 1000;
    if (!m.name.trim()) errors.push(`Payment ${i + 1}: add a name.`);
    if (toUnits(m.amount) === null) errors.push(`Payment ${i + 1}: enter an amount above 0 (up to 7 decimals).`);
    if (!(end > now && end <= now + 365 * 86_400_000)) errors.push(`Payment ${i + 1}: choose a deadline from today to within 365 days.`);
  });
  return errors;
}

/** The exact text whose SHA-256 goes on chain. */
export function buildTerms(f: Form, client: string, id = contractId()): string {
  return JSON.stringify({
    version: 1, network: "testnet", contract: id, token: XLM_SAC, client,
    freelancer: f.freelancer.trim(), resolver: f.resolver.trim(), backup: f.backup.trim() || null,
    description: f.description.trim(),
    milestones: f.milestones.map(m => ({ name: m.name.trim(), stroops: String(toUnits(m.amount)), deadline: toDeadline(m.deadline) })),
  });
}
export const sha256 = async (text: string) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

export async function createArgs(f: Form, client: string, terms: string) {
  return {
    client, freelancer: f.freelancer.trim(), resolver: f.resolver.trim(), backup: f.backup.trim() || undefined,
    terms: await sha256(terms),
    inputs: f.milestones.map(m => ({ amount: toUnits(m.amount)!, deadline: BigInt(toDeadline(m.deadline)) })),
    total: total(f.milestones),
  };
}

export type Agreement = {
  client: string; freelancer: string; resolver: string; backup: string | null; terms: string; total: bigint; state: string;
  milestones: { amount: bigint; deadline: number; step: string }[];
};
export function decodeAgreement(value: xdr.ScVal): Agreement {
  const a = scValToNative(value);
  return {
    client: a.client, freelancer: a.freelancer, resolver: a.resolver, backup: a.backup ?? null,
    terms: Buffer.from(a.terms).toString("hex"), total: a.total, state: String(a.state[0]),
    milestones: a.milestones.map((m: { amount: bigint; deadline: bigint; step: string[] }) => ({ amount: m.amount, deadline: Number(m.deadline), step: String(m.step[0]) })),
  };
}

type Reader = Pick<rpc.Server, "simulateTransaction">;
/** Read-only call by simulation: nothing is signed or sent. */
async function view(method: string, args: xdr.ScVal[], server: Reader, id: string): Promise<xdr.ScVal> {
  if (!id) throw new Error("No contract is configured.");
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(id).call(method, ...args)).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(explain(sim.error));
  if (!sim.result) throw new Error("The network returned no result.");
  return sim.result.retval;
}
export async function readAgreement(agreementId: string, server: Reader = new rpc.Server(rpcUrl()), id = contractId()) {
  return decodeAgreement(await view("get", [xdr.ScVal.scvU64(BigInt(agreementId) as never)], server, id));
}
export async function readToken(server: Reader = new rpc.Server(rpcUrl()), id = contractId()): Promise<string> {
  return scValToNative(await view("get_token", [], server, id));
}

// Browser-only convenience: which agreements this browser has seen, and their terms text.
type Saved = Record<string, string>;
const key = () => `trustpay:${contractId()}`;
export function saved(): Saved {
  try { return JSON.parse(localStorage.getItem(key()) ?? "{}"); } catch { return {}; }
}
export function remember(agreementId: string, terms = "") {
  try { const all = saved(); localStorage.setItem(key(), JSON.stringify({ ...all, [agreementId]: terms || all[agreementId] || "" })); } catch { /* storage blocked */ }
}
export const shareLink = (origin: string, agreementId: string, terms: string) =>
  `${origin}/agreements/${agreementId}#terms=${encodeURIComponent(terms)}`;
