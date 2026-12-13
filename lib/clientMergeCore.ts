// Tidying clients (13 Dec 2026): spotting look-alikes and working out a merge. Plain rules, no database.
import { sameName } from "./sageCore.ts";

export type MergeClient = {
  id: number; name: string; type?: string | null; website?: string | null; address?: string | null; notes?: string | null;
  billingName?: string | null; billingAddress?: string | null; billingEmail?: string | null; paymentTermsDays?: number | null;
  accountRef?: string | null; twsAccountRef?: string | null; companyNumber?: string | null; targetAccount?: boolean;
  targetOwnerId?: number | null; targetSource?: string | null; archivedAt?: Date | string | null;
};

const tidy = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(limited|ltd|plc|llp|uk|the|company|co)\b/g, "").replace(/[^a-z0-9]/g, "");

/** How many single-letter changes turn one into the other (stops early past `max`). */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Why two clients look like the same company, or null. */
export function lookAlike(a: MergeClient, b: MergeClient): string | null {
  const num = (s?: string | null) => (s ?? "").trim().toUpperCase();
  if (num(a.companyNumber) && num(a.companyNumber) === num(b.companyNumber)) return "same company number";
  if (num(a.accountRef) && num(a.accountRef) === num(b.accountRef)) return "same Sage code";
  if (sameName(a.name, b.name)) return "same name (apart from Ltd, The and so on)";
  const x = tidy(a.name), y = tidy(b.name);
  if (x.length >= 6 && y.length >= 6 && editDistance(x, y, 2) <= (Math.min(x.length, y.length) >= 10 ? 2 : 1)) return "names nearly the same";
  if (a.billingName && b.billingName && sameName(a.billingName, b.billingName)) return "same billing name";
  return null;
}

/** Every look-alike pair, the smaller id first, leaving out pairs someone said are different. */
export function lookAlikePairs(clients: MergeClient[], notSame: Set<string> = new Set()) {
  const out: { a: MergeClient; b: MergeClient; why: string }[] = [];
  const sorted = [...clients].sort((p, q) => p.id - q.id);
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
    const a = sorted[i], b = sorted[j];
    if (notSame.has(`${a.id}:${b.id}`)) continue;
    const why = lookAlike(a, b);
    if (why) out.push({ a, b, why });
  }
  return out;
}

const FILL = ["type", "website", "address", "billingName", "billingAddress", "billingEmail", "paymentTermsDays", "accountRef", "twsAccountRef", "companyNumber", "targetOwnerId", "targetSource"] as const;
const LABEL: Record<string, string> = { website: "website", address: "address", billingName: "billing name", billingAddress: "billing address", billingEmail: "billing email", paymentTermsDays: "payment terms", accountRef: "Sage code", twsAccountRef: "TWS Sage code", companyNumber: "company number", type: "type", targetOwnerId: "target owner", targetSource: "target source" };
const blank = (v: unknown) => v == null || (typeof v === "string" && !v.trim());

/**
 * What the kept client gets from the one merged into it: any detail the kept one hasn't got, both notes,
 * target account if either is. `clashes` lists details both have and that differ (the kept one wins).
 */
export function mergedFields(keep: MergeClient, drop: MergeClient) {
  const data: Record<string, unknown> = {};
  const filled: string[] = [], clashes: { field: string; keep: string; drop: string }[] = [];
  for (const f of FILL) {
    const k = keep[f], d = drop[f];
    if (blank(d)) continue;
    if (blank(k)) { data[f] = d; filled.push(LABEL[f]); }
    else if (String(k).trim().toLowerCase() !== String(d).trim().toLowerCase() && f !== "type") clashes.push({ field: LABEL[f], keep: String(k), drop: String(d) });
  }
  if (!blank(drop.notes)) data.notes = blank(keep.notes) ? drop.notes : `${keep.notes!.trim()}\n\nFrom ${drop.name}: ${drop.notes!.trim()}`;
  if (drop.targetAccount && !keep.targetAccount) data.targetAccount = true;
  if (keep.archivedAt && !drop.archivedAt) data.archivedAt = null; // the live one wins
  return { data, filled, clashes };
}
