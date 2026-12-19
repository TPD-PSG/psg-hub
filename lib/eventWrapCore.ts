// Events stage 4.5 (19 Dec 2026, mock-up "Wrap and report"): budget against actual and margin, the final account
// (only agreed extras go to Finance), the debrief, ratings, the after-the-event list, closing and re-booking.
// Pure rules, shared with the tests.

export type Tone = "good" | "warn" | "bad" | "plain";
export const FEEDBACK = { to_send: "To send", sent: "Sent", in: "Back in" } as const;
export const CASE_STUDY = { none: "Not started", draft: "Draft", done: "In the library" } as const;
export const CARBON = { to_run: "To run", done: "Done" } as const;

export type Wrap = {
  clientScore: number | null; wentWell: string | null; changeNext: string | null; damage: string | null;
  feedback: keyof typeof FEEDBACK; testimonial: string | null; photos: number | null; photosLink: string | null;
  caseStudy: keyof typeof CASE_STUDY; carbon: keyof typeof CARBON; carbonNote: string | null;
};
const EMPTY: Wrap = { clientScore: null, wentWell: null, changeNext: null, damage: null, feedback: "to_send", testimonial: null, photos: null, photosLink: null, caseStudy: "none", carbon: "to_run", carbonNote: null };

export function readWrapJson(raw: string | null | undefined): Wrap {
  try { return { ...EMPTY, ...(raw ? JSON.parse(raw) : {}) }; } catch { return { ...EMPTY }; }
}

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);
/** A change to the wrap-up from the form. Returns the whole new wrap, or an error. */
export function patchWrap(cur: Wrap, b: Record<string, unknown>): { error: string } | Wrap {
  const w = { ...cur };
  if (b.clientScore !== undefined) {
    const n = b.clientScore === null || b.clientScore === "" ? null : Number(b.clientScore);
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > 10)) return { error: "The client score is 0 to 10" };
    w.clientScore = n;
  }
  for (const k of ["wentWell", "changeNext", "damage", "testimonial", "carbonNote"] as const) if (b[k] !== undefined) w[k] = txt(b[k], 4000);
  if (b.photosLink !== undefined) { const l = txt(b.photosLink, 500); if (l && !/^https?:\/\//i.test(l)) return { error: "The photo library link starts with https://" }; w.photosLink = l; }
  if (b.photos !== undefined) { const n = b.photos === null || b.photos === "" ? null : Number(b.photos); if (n !== null && (!Number.isInteger(n) || n < 0 || n > 100000)) return { error: "Photos is a number" }; w.photos = n; }
  if (b.feedback !== undefined) { if (typeof b.feedback !== "string" || !(b.feedback in FEEDBACK)) return { error: "Choose where the feedback form is" }; w.feedback = b.feedback as Wrap["feedback"]; }
  if (b.caseStudy !== undefined) { if (typeof b.caseStudy !== "string" || !(b.caseStudy in CASE_STUDY)) return { error: "Choose where the case study is" }; w.caseStudy = b.caseStudy as Wrap["caseStudy"]; }
  if (b.carbon !== undefined) { if (typeof b.carbon !== "string" || !(b.carbon in CARBON)) return { error: "Choose where the carbon report is" }; w.carbon = b.carbon as Wrap["carbon"]; }
  return w;
}

export function readRating(b: Record<string, unknown>): { error: string } | { kind: "supplier" | "crew"; name: string; supplierId: number | null; score: number; note: string | null } {
  const name = txt(b.name, 120);
  if (!name) return { error: "Say who you're rating" };
  const score = Number(b.score);
  if (!Number.isFinite(score) || score < 1 || score > 5 || Math.round(score * 2) !== score * 2) return { error: "Rate 1 to 5" };
  const sid = Number(b.supplierId);
  return { kind: b.kind === "crew" ? "crew" : "supplier", name, supplierId: Number.isInteger(sid) && sid > 0 ? sid : null, score, note: txt(b.note, 1000) };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Budget against actual, a row per department (the mock-up's table). diff > 0 is over budget. */
export function budgetRows(depts: { name: string; allocation: number; net: number }[]) {
  const rows = depts.map(d => ({ line: d.name, budget: r2(d.allocation), actual: r2(d.net), diff: r2(d.net - d.allocation) }));
  const budget = r2(rows.reduce((t, r) => t + r.budget, 0)), actual = r2(rows.reduce((t, r) => t + r.actual, 0));
  return { rows, budget, actual, diff: r2(actual - budget) };
}

/** What PSG earns (the fee plus agreed extras) against what it cost. */
export function margin(fee: number | null, extras: number, actual: number) {
  const income = r2((fee ?? 0) + extras);
  if (!income) return { income, profit: r2(-actual), pct: null as number | null };
  return { income, profit: r2(income - actual), pct: Math.round(((income - actual) / income) * 1000) / 10 };
}

type Var = { id: number; title: string; amount: number | null; status: string; kind: string };
/** Agreed extras: signed variations to the contract. Anything not yet sent to Finance is listed as new. */
export function extras(contracts: Var[], sent: { id: number }[]) {
  const signed = contracts.filter(c => c.kind === "variation" && c.status === "signed" && (c.amount ?? 0) !== 0);
  const ids = new Set(sent.map(s => s.id));
  const items = signed.map(c => ({ id: c.id, title: c.title, amount: r2(c.amount ?? 0), sent: ids.has(c.id) }));
  return { items, total: r2(items.reduce((t, x) => t + x.amount, 0)), toSend: items.filter(x => !x.sent) };
}

/** The fee line of the final account. */
export function feeLine(stages: { amount: number; paid: boolean; paidAt: Date | string | null }[], build: Date | string | null) {
  if (!stages.length) return { text: "No fee stages set", tone: "warn" as Tone };
  const unpaid = stages.filter(s => !s.paid);
  if (unpaid.length) return { text: `£${r2(unpaid.reduce((t, s) => t + s.amount, 0)).toLocaleString("en-GB")} still to pay`, tone: "bad" as Tone };
  const b = build ? new Date(build).getTime() : null;
  const late = b != null && stages.some(s => s.paidAt && new Date(s.paidAt).getTime() > b + 864e5);
  return late ? { text: "Paid in full (some after the build)", tone: "good" as Tone } : { text: "Paid in full before build", tone: "good" as Tone };
}

/** What still stops the event closing. */
export function closeBlockers(w: Wrap, x: { toSend: unknown[] }, status: string): string[] {
  const out: string[] = [];
  if (status === "closed") out.push("It's already closed");
  if (status === "cancelled") out.push("It was cancelled");
  if (status === "pencilled") out.push("It never went ahead (still pencilled)");
  if (w.clientScore == null) out.push("Add the client score in the debrief");
  if (x.toSend.length) out.push("Send the agreed extras to Finance");
  return out;
}

/** The same dates next year, on the same weekdays (52 weeks on; 53 if that lands before the same date). */
export function nextYear(d: Date | string | null | undefined): string | undefined {
  if (!d) return undefined;
  const t = new Date(d), same = new Date(t); same.setUTCFullYear(t.getUTCFullYear() + 1);
  let n = new Date(t.getTime() + 364 * 864e5);
  if (same.getTime() - n.getTime() > 3 * 864e5) n = new Date(n.getTime() + 7 * 864e5);
  return n.toISOString().slice(0, 10);
}

export function afterList(w: Wrap, rebook: { id: number; name: string } | null) {
  return [
    { key: "feedback", label: "Client feedback form and testimonial", value: FEEDBACK[w.feedback], tone: (w.feedback === "to_send" ? "warn" : "good") as Tone },
    { key: "photos", label: "Photos and video to the library", value: w.photos ? `${w.photos} added` : w.photosLink ? "Linked" : "None yet", tone: (w.photos || w.photosLink ? "good" : "warn") as Tone },
    { key: "caseStudy", label: "Case study and tender library", value: CASE_STUDY[w.caseStudy], tone: (w.caseStudy === "done" ? "good" : w.caseStudy === "draft" ? "plain" : "warn") as Tone },
    { key: "carbon", label: "Carbon and sustainability report", value: CARBON[w.carbon], tone: (w.carbon === "done" ? "good" : "warn") as Tone },
    { key: "rebook", label: "Re-book next year", value: rebook ? "Dates pencilled" : "Not yet", tone: (rebook ? "good" : "plain") as Tone },
  ];
}
