// Inter-company charges, stage 2 (11 Dec 2026): each month's charges. Drafted from the rules on the 1st
// by the daily job (or by hand); one-off lines typed in with a note; lines say where they came from.
import { prisma } from "@/lib/prisma";
import { EDITABLE, calcLine, goodMonth, ruleLine, totals, ukMonth, COS, type Co } from "@/lib/intercompanyCore";
import { syncFeeds } from "@/lib/intercompanyFeeds";

export { EDITABLE };


/** Lines from today's rules that make a set amount each month. */
async function linesFromRules() {
  const rules = await prisma.icRule.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  return rules.map(r => ruleLine({ ...r, kind: r.kind as never, from: r.from as Co })).filter(l => l != null);
}

/** Makes the month's draft if it isn't there yet. by = a person's name, or null for the daily job. */
export async function draftMonth(month: string, by: string | null) {
  const had = await prisma.icMonth.findUnique({ where: { month } });
  if (had) return { month: had, made: false };
  const lines = await linesFromRules();
  try {
    const m = await prisma.icMonth.create({ data: { month, draftedBy: by, lines: { create: lines.map(l => ({ ...l, createdBy: by })) } } });
    return { month: m, made: true };
  } catch (e) {
    // two drafts at once: the other one won
    if (e instanceof Error && e.message.includes("Unique constraint")) return { month: (await prisma.icMonth.findUnique({ where: { month } }))!, made: false };
    throw e;
  }
}

/** The daily job: this UK month's draft, made on the 1st (or the first run after, if one is missed). */
export async function dailyDraft(now: Date = new Date()) {
  // nothing set up yet: no empty months
  if (!(await prisma.icRule.count({ where: { archived: false } }))) return null;
  const r = await draftMonth(ukMonth(now), null);
  await syncFeeds(r.month.month, now);
  return r;
}

/** Puts the rule lines back as today's rules say (a draft only). One-offs and bills stay. */
export async function redraft(month: string, by: string) {
  const m = await prisma.icMonth.findUnique({ where: { month } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (!EDITABLE.has(m.status)) return { error: "This month is approved, so it can't change", status: 409 };
  const lines = await linesFromRules();
  await prisma.$transaction([
    prisma.icLine.deleteMany({ where: { monthId: m.id, source: "rule" } }),
    prisma.icLine.createMany({ data: lines.map(l => ({ ...l, monthId: m.id, createdBy: by })) }),
    prisma.icMonth.update({ where: { id: m.id }, data: { draftedAt: new Date(), draftedBy: by } }),
  ]);
  return { ok: true };
}

/** A one-off line, typed in with a note. */
export async function addOneOff(month: string, b: Record<string, unknown>, by: string) {
  const m = await prisma.icMonth.findUnique({ where: { month } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (!EDITABLE.has(m.status)) return { error: "This month is approved, so it can't change", status: 409 };
  const from = b.from as Co;
  if (!COS.includes(from)) return { error: "Say which company charges" };
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) : "";
  if (!name) return { error: "Say what the charge is for" };
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 500) : "";
  if (!note) return { error: "Add a note saying why: one-off charges need one" };
  const amount = Number(String(b.amount ?? "").replace(/[£,\s]/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return { error: "The amount must be more than £0" };
  const vatRate = Number(b.vatRate ?? 20);
  if (![0, 5, 20].includes(vatRate)) return { error: "VAT must be 20%, 5% or 0%" };
  const code = (v: unknown) => (typeof v === "string" && /^\d{4,8}$/.test(v.trim()) ? v.trim() : null);
  if ((b.salesNominal && !code(b.salesNominal)) || (b.purchaseNominal && !code(b.purchaseNominal))) return { error: "Sage nominal codes are 4 to 8 digits" };
  const c = calcLine(amount, null, vatRate);
  const line = await prisma.icLine.create({
    data: {
      monthId: m.id, kind: "oneoff", from, name, note, ...c, vatRate, salesNominal: code(b.salesNominal), purchaseNominal: code(b.purchaseNominal),
      source: "oneoff", sourceKey: `oneoff:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, createdBy: by,
    },
  });
  return { line };
}

/** Takes a line off a draft. A one-off is deleted. A bill, Sage row or ad spend is kept, left out of the
 *  totals, so the feeds don't add it again (and it can be put back). Rule lines change with the rule. */
export async function removeLine(id: number) {
  const l = await prisma.icLine.findUnique({ where: { id }, include: { month: { select: { status: true } } } });
  if (!l) return { error: "That line isn't there any more", status: 404 };
  if (!EDITABLE.has(l.month.status)) return { error: "This month is approved, so it can't change", status: 409 };
  if (l.source === "rule") return { error: "Lines from a rule change with the rule: change or remove the rule, then redraft", status: 400 };
  if (l.source === "oneoff") await prisma.icLine.delete({ where: { id } });
  else await prisma.icLine.update({ where: { id }, data: { excluded: true } });
  return { ok: true };
}

/** Puts a bill, Sage row or ad spend that was left out back on its (draft) month. */
export async function restoreLine(id: number) {
  const l = await prisma.icLine.findUnique({ where: { id }, include: { month: { select: { status: true } } } });
  if (!l) return { error: "That line isn't there any more", status: 404 };
  if (!EDITABLE.has(l.month.status)) return { error: "This month is approved, so it can't change", status: 409 };
  await prisma.icLine.update({ where: { id }, data: { excluded: false } });
  return { ok: true };
}

/** Everything the month page shows. */
export async function monthView(month: string) {
  if (!goodMonth(month)) return null;
  // new bills and ad spend first, so what's shown is up to date (this month's draft only)
  await syncFeeds(month);
  const m = await prisma.icMonth.findUnique({ where: { month }, include: { lines: { orderBy: [{ source: "asc" }, { id: "asc" }] } } });
  const months = await prisma.icMonth.findMany({ orderBy: { month: "desc" }, select: { month: true, status: true } });
  if (!m) return { month, drafted: false as const, months, current: ukMonth() };
  const order = ["staff", "mgmt", "fixed", "storage", "bill", "ads", "mkt_team", "mkt_tool", "oneoff"];
  const lines = [...m.lines].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.id - b.id);
  return {
    month, drafted: true as const, months, current: ukMonth(),
    id: m.id, status: m.status, draftedAt: m.draftedAt, draftedBy: m.draftedBy, editable: EDITABLE.has(m.status),
    lines, totals: totals(lines),
  };
}

/** A person's name for the record. */
export async function personName(userId: number) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
  return u?.name || u?.email || "Someone";
}
