import { StrKey } from "@stellar/stellar-sdk";
export type Milestone = { name: string; amount: string; deadline: string };
export type Status = "Released" | "Submitted" | "Funded";

/** Token amount (7 decimals) to integer units. Returns null if invalid or not positive. */
export function toUnits(v: string): bigint | null {
  const m = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(v.trim());
  if (!m) return null;
  const n = BigInt(m[1]) * 10_000_000n + BigInt((m[2] ?? "").padEnd(7, "0"));
  return n > 0n ? n : null;
}
export const formatUnits = (n: bigint) =>
  `${n / 10_000_000n}.${(n % 10_000_000n).toString().padStart(7, "0")}`.replace(/\.?0+$/, "");
export const total = (ms: Milestone[]) => ms.reduce((s, m) => s + (toUnits(m.amount) ?? 0n), 0n);

export function validate(freelancer: string, ms: Milestone[], now = Date.now()): string[] {
  const errors: string[] = [];
  if (!StrKey.isValidEd25519PublicKey(freelancer.trim())) errors.push("Enter a valid Stellar address (starts with G).");
  if (!ms.length) errors.push("Add at least one milestone.");
  ms.forEach((m, i) => {
    if (!m.name.trim()) errors.push(`Payment ${i + 1}: add a name.`);
    if (toUnits(m.amount) === null) errors.push(`Payment ${i + 1}: enter an amount above 0 (up to 7 decimals).`);
    if (!(Date.parse(m.deadline) > now)) errors.push(`Payment ${i + 1}: choose a future deadline.`);
  });
  return errors;
}
export const sample = { id: "sample", title: "Website redesign (sample data)", milestones: [
  { name: "Initial design", amount: "150", status: "Released" as Status },
  { name: "Development", amount: "200", status: "Submitted" as Status },
  { name: "Final delivery", amount: "150", status: "Funded" as Status } ] };
