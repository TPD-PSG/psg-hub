// Events stage 4.4 (19 Dec 2026, mock-up "Income"): sponsors, traders and concessions, and fundraising. Pure rules,
// shared with the tests.

export type Tone = "good" | "warn" | "bad" | "plain";
export const SPONSOR_STATUS = { talking: "Talking", agreed: "Agreed", invoiced: "Invoiced", paid: "Paid", lost: "Lost" } as const;
export const TRADER_KINDS = { food: "Food", bar: "Bar", retail: "Retail", other: "Other" } as const;
export const TRADER_STATUS = { applied: "Applied", offered: "Offered", confirmed: "Confirmed", paid: "Paid", cancelled: "Cancelled" } as const;
export const FUNDRAISE_KINDS = { donation: "Donations", raffle: "Raffle", auction: "Auction", collection: "Collections", pledge: "Pledges", other: "Other" } as const;
/** The paperwork each kind of trader sends in. Gas only for traders cooking with gas. */
export const PAPERS = { hygiene: "Hygiene", pli: "PLI", gas: "Gas cert", ra: "Risk assessment", licence: "Licence" } as const;
export type Paper = keyof typeof PAPERS;

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const opt = (v: unknown, max: number) => txt(v, max) || null;
const money = (v: unknown): number | null | undefined => { if (v === null || v === "") return null; const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[£,\s]/g, "")) : NaN; return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : undefined; };
export const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const email = (v: unknown) => { const e = txt(v, 200).toLowerCase(); return !e ? null : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : undefined; };

type Out = Record<string, unknown>;
function common(b: Record<string, unknown>, creating: boolean, out: Out, what: string): string | null {
  if (creating || b.name !== undefined) { const n = txt(b.name, 120); if (!n) return `Name the ${what}`; out.name = n; }
  if (b.contact !== undefined) out.contact = opt(b.contact, 120);
  if (b.email !== undefined) { const e = email(b.email); if (e === undefined) return "That email doesn't look right"; out.email = e; }
  if (b.notes !== undefined) out.notes = opt(b.notes, 2000);
  return null;
}

export function readSponsor(b: Record<string, unknown>, creating: boolean): { error: string } | Out {
  const out: Out = {};
  const err = common(b, creating, out, "sponsor"); if (err) return { error: err };
  if (b.benefits !== undefined) out.benefits = opt(b.benefits, 500);
  if (b.value !== undefined) { const v = money(b.value); if (v === undefined) return { error: "The value is an amount" }; out.value = v; }
  if (b.status !== undefined) { if (typeof b.status !== "string" || !(b.status in SPONSOR_STATUS)) return { error: "Choose a status" }; out.status = b.status; }
  if (b.invoiceRef !== undefined) out.invoiceRef = opt(b.invoiceRef, 60);
  return out;
}

export function readTrader(b: Record<string, unknown>, creating: boolean): { error: string } | Out {
  const out: Out = {};
  const err = common(b, creating, out, "trader"); if (err) return { error: err };
  if (b.kind !== undefined) { if (typeof b.kind !== "string" || !(b.kind in TRADER_KINDS)) return { error: "Choose food, bar, retail or other" }; out.kind = b.kind; }
  if (b.pitch !== undefined) out.pitch = opt(b.pitch, 30);
  if (b.size !== undefined) out.size = opt(b.size, 40);
  if (b.fee !== undefined) { const v = money(b.fee); if (v === undefined) return { error: "The pitch fee is an amount" }; out.fee = v; }
  if (b.percent !== undefined) { const v = b.percent === null || b.percent === "" ? null : Number(b.percent); if (v !== null && (!Number.isFinite(v) || v < 0 || v > 100)) return { error: "The share of takings is a percentage" }; out.percent = v; }
  if (b.gas !== undefined) out.gas = b.gas === true;
  if (b.status !== undefined) { if (typeof b.status !== "string" || !(b.status in TRADER_STATUS)) return { error: "Choose a status" }; out.status = b.status; }
  if (b.paperwork !== undefined) {
    const p = (b.paperwork ?? {}) as Record<string, unknown>;
    out.paperwork = JSON.stringify(Object.fromEntries(Object.keys(PAPERS).filter(k => p[k] === true).map(k => [k, true])));
  }
  return out;
}

export function readFundraise(b: Record<string, unknown>, creating: boolean): { error: string } | Out {
  const out: Out = {};
  if (creating || b.kind !== undefined) { const k = typeof b.kind === "string" && b.kind in FUNDRAISE_KINDS ? b.kind : creating ? "donation" : null; if (!k) return { error: "Choose what kind" }; out.kind = k; }
  if (creating || b.label !== undefined) { const l = txt(b.label, 120); if (!l) return { error: "Say what it is (e.g. Raffle tickets, Lot 4)" }; out.label = l; }
  if (b.donor !== undefined) out.donor = opt(b.donor, 120);
  if (b.winner !== undefined) out.winner = opt(b.winner, 120);
  if (creating || b.amount !== undefined) { const v = money(b.amount ?? 0); if (v === undefined || v === null) return { error: "The amount is an amount" }; out.amount = v; }
  if (b.paid !== undefined) out.paid = b.paid !== false;
  return out;
}

export function papersNeeded(t: { kind: string; gas: boolean }): Paper[] {
  const base: Paper[] = t.kind === "food" ? ["hygiene", "pli", "ra"] : t.kind === "bar" ? ["pli", "licence", "ra"] : ["pli"];
  return t.gas ? [...base, "gas"] : base;
}
export function readPapers(raw: string | null | undefined): Partial<Record<Paper, boolean>> { try { return raw ? JSON.parse(raw) : {}; } catch { return {}; } }

/** The paperwork column, like the mock-up: "Hygiene, PLI, gas in", "Gas cert missing", "All in". */
export function paperworkLine(t: { kind: string; gas: boolean; paperwork: string | null }): { text: string; tone: Tone; missing: Paper[] } {
  const need = papersNeeded(t), have = readPapers(t.paperwork);
  const missing = need.filter(p => !have[p]);
  if (!missing.length) return { text: "All in", tone: "good", missing };
  if (missing.length === need.length) return { text: "Nothing in yet", tone: "bad", missing };
  return { text: `${missing.map(p => PAPERS[p]).join(", ")} missing`, tone: "warn", missing };
}

/** The fee column: "£450", "£600 + 10%", "10% of takings". */
export const traderFee = (t: { fee: number | null; percent: number | null }) =>
  t.fee != null && t.percent ? `${gbp(t.fee)} + ${t.percent}%` : t.fee != null ? gbp(t.fee) : t.percent ? `${t.percent}% of takings` : "–";

/** The sponsor's status column: a logo waiting comes first, as in the mock-up. */
export function sponsorShow(s: { status: string; logoStatus: string }): { label: string; tone: Tone } {
  if (s.status === "lost") return { label: "Lost", tone: "plain" };
  if (s.logoStatus === "to_approve") return { label: "Logo to approve", tone: "warn" };
  if (s.logoStatus === "changes") return { label: "Logo changes asked", tone: "warn" };
  return { label: SPONSOR_STATUS[s.status as keyof typeof SPONSOR_STATUS] ?? "Talking", tone: s.status === "paid" ? "good" : s.status === "talking" ? "plain" : s.status === "agreed" ? "plain" : "warn" };
}

export function incomeTotals(sponsors: { status: string; value: number | null }[], traders: { status: string; fee: number | null }[], lines: { amount: number; paid: boolean }[], target: number | null) {
  const r = (n: number) => Math.round(n * 100) / 100;
  const sp = sponsors.filter(s => s.status !== "lost" && s.status !== "talking");
  const tr = traders.filter(t => t.status === "confirmed" || t.status === "paid");
  const raised = r(lines.reduce((t, l) => t + l.amount, 0));
  return {
    sponsors: r(sp.reduce((t, s) => t + (s.value ?? 0), 0)), sponsorsPaid: r(sponsors.filter(s => s.status === "paid").reduce((t, s) => t + (s.value ?? 0), 0)), sponsorCount: sp.length,
    traders: r(tr.reduce((t, x) => t + (x.fee ?? 0), 0)), traderCount: tr.length,
    raised, toCollect: r(lines.filter(l => !l.paid).reduce((t, l) => t + l.amount, 0)), target, toTarget: target != null ? r(Math.max(0, target - raised)) : null,
  };
}

export function fundraiseByKind(lines: { kind: string; amount: number }[]) {
  return (Object.keys(FUNDRAISE_KINDS) as (keyof typeof FUNDRAISE_KINDS)[]).map(k => ({ kind: k, label: FUNDRAISE_KINDS[k], amount: Math.round(lines.filter(l => l.kind === k).reduce((t, l) => t + l.amount, 0) * 100) / 100, count: lines.filter(l => l.kind === k).length })).filter(k => k.count);
}
