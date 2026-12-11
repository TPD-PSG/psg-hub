// Inter-company charges, stage 2 (11 Dec 2026): each month's charges. Drafted from the rules on the 1st
// by the daily job (or by hand); one-off lines typed in with a note; lines say where they came from.
import { prisma } from "@/lib/prisma";
import { EDITABLE, calcLine, goodMonth, ruleLine, totals, ukMonth, COS, type Co } from "@/lib/intercompanyCore";
import { syncFeeds } from "@/lib/intercompanyFeeds";
import { changed, logEvent } from "@/lib/intercompanyEvents";
import { icSettings } from "@/lib/intercompany";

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
    await logEvent(m.id, by ? "Drafted from the rules" : "Drafted from the rules by the Hub", { name: by });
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
  await logEvent(m.id, "Redrafted from the rules", { name: by });
  await changed(m.id, "redrafted from the rules", by);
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
  await logEvent(m.id, `One-off added: ${name}, ${from} charges £${c.net.toFixed(2)}`, { name: by });
  await changed(m.id, `one-off "${name}" added`, by);
  return { line };
}

/** Takes a line off a draft. A one-off is deleted. A bill, Sage row or ad spend is kept, left out of the
 *  totals, so the feeds don't add it again (and it can be put back). Rule lines change with the rule. */
export async function removeLine(id: number, by: string) {
  const l = await prisma.icLine.findUnique({ where: { id }, include: { month: { select: { status: true } } } });
  if (!l) return { error: "That line isn't there any more", status: 404 };
  if (!EDITABLE.has(l.month.status)) return { error: "This month is approved, so it can't change", status: 409 };
  if (l.source === "rule") return { error: "Lines from a rule change with the rule: change or remove the rule, then redraft", status: 400 };
  if (l.source === "oneoff") await prisma.icLine.delete({ where: { id } });
  else await prisma.icLine.update({ where: { id }, data: { excluded: true } });
  await logEvent(l.monthId, `${l.source === "oneoff" ? "Taken off" : "Left out"}: ${l.name}${l.detail ? ` (${l.detail})` : ""}`, { name: by });
  await changed(l.monthId, `"${l.name}" taken off`, by);
  return { ok: true };
}

/** Puts a bill, Sage row or ad spend that was left out back on its (draft) month. */
export async function restoreLine(id: number, by: string) {
  const l = await prisma.icLine.findUnique({ where: { id }, include: { month: { select: { status: true } } } });
  if (!l) return { error: "That line isn't there any more", status: 404 };
  if (!EDITABLE.has(l.month.status)) return { error: "This month is approved, so it can't change", status: 409 };
  await prisma.icLine.update({ where: { id }, data: { excluded: false } });
  await logEvent(l.monthId, `Put back: ${l.name}${l.detail ? ` (${l.detail})` : ""}`, { name: by });
  await changed(l.monthId, `"${l.name}" put back`, by);
  return { ok: true };
}

/** Everything the month page shows. */
export async function monthView(month: string) {
  if (!goodMonth(month)) return null;
  // new bills and ad spend first, so what's shown is up to date (this month's draft only)
  await syncFeeds(month);
  const m = await prisma.icMonth.findUnique({ where: { month }, include: { lines: { orderBy: [{ source: "asc" }, { id: "asc" }] }, events: { orderBy: { at: "desc" } } } });
  const months = await prisma.icMonth.findMany({ orderBy: { month: "desc" }, select: { month: true, status: true } });
  if (!m) return { month, drafted: false as const, months, current: ukMonth() };
  const order = ["staff", "mgmt", "fixed", "storage", "bill", "ads", "mkt_team", "mkt_tool", "oneoff"];
  const lines = [...m.lines].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.id - b.id);
  return {
    month, drafted: true as const, months, current: ukMonth(),
    id: m.id, status: m.status, draftedAt: m.draftedAt, draftedBy: m.draftedBy, editable: EDITABLE.has(m.status),
    lines, totals: totals(lines),
    approvals: {
      PSG: m.psgApprovedAt ? { by: m.psgApprovedBy, byId: m.psgApprovedById, at: m.psgApprovedAt } : null,
      TWS: m.twsApprovedAt ? { by: m.twsApprovedBy, byId: m.twsApprovedById, at: m.twsApprovedAt } : null,
    },
    approvedAt: m.approvedAt, dueDate: m.dueDate,
    approvers: await approverNames(),
    events: m.events.map(e => ({ id: e.id, at: e.at, by: e.byName, text: e.text })),
  };
}

/** A person's name for the record. */
export async function personName(userId: number) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
  return u?.name || u?.email || "Someone";
}

// ── Approval (stage 4) ───────────────────────────────────────────────────────

const DAY_MS = 86400e3;

/** Approves the month for one company. Only that company's named approvers, one person per side; both
 *  done = approved and locked, with the net due the pay-by days later. */
export async function approve(month: string, co: Co, userId: number) {
  const s = await icSettings();
  const list = co === "PSG" ? s.psgApprovers : s.twsApprovers;
  if (!list.includes(userId)) return { error: `You're not one of ${co}'s approvers`, status: 403 };
  const m = await prisma.icMonth.findUnique({ where: { month }, include: { lines: true } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (m.status !== "draft") return { error: "This month is already approved", status: 409 };
  const mine = co === "PSG" ? m.psgApprovedAt : m.twsApprovedAt;
  if (mine) return { error: `${co} has already approved it`, status: 409 };
  const otherBy = co === "PSG" ? m.twsApprovedById : m.psgApprovedById;
  if (otherBy === userId) return { error: "You've approved it for the other company: a different person approves for each", status: 409 };
  if (!m.lines.some(l => !l.excluded)) return { error: "There's nothing on this month to approve", status: 400 };
  const name = await personName(userId);
  const now = new Date();
  const data = co === "PSG" ? { psgApprovedById: userId, psgApprovedBy: name, psgApprovedAt: now } : { twsApprovedById: userId, twsApprovedBy: name, twsApprovedAt: now };
  const both = co === "PSG" ? !!m.twsApprovedAt : !!m.psgApprovedAt;
  const t = totals(m.lines);
  const due = new Date(now.getTime() + s.payByDays * DAY_MS);
  // only if nothing changed it meanwhile (a change takes the other approval off)
  const done = await prisma.icMonth.updateMany({
    where: { id: m.id, status: "draft", psgApprovedAt: m.psgApprovedAt, twsApprovedAt: m.twsApprovedAt },
    data: { ...data, ...(both ? { status: "approved", approvedAt: now, dueDate: due } : {}) },
  });
  if (!done.count) return { error: "The month changed while you were approving: have another look", status: 409 };
  await logEvent(m.id, `Approved for ${co} (net ${t.owes ? `${t.owes} owes ${t.owes === "PSG" ? "TWS" : "PSG"} £${t.netDue.toFixed(2)}` : "nil"})`, { id: userId, name });
  if (both) await logEvent(m.id, `Approved by both companies: locked. Net due by ${due.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })}`, { id: userId, name });
  return { ok: true, approved: both };
}

/** Takes back your own approval, while the other company hasn't approved yet. */
export async function unapprove(month: string, co: Co, userId: number) {
  const m = await prisma.icMonth.findUnique({ where: { month } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (m.status !== "draft") return { error: "Both companies have approved, so it's locked", status: 409 };
  const by = co === "PSG" ? m.psgApprovedById : m.twsApprovedById;
  if (by !== userId) return { error: "Only the person who approved can take it back", status: 403 };
  await prisma.icMonth.update({ where: { id: m.id }, data: co === "PSG" ? { psgApprovedById: null, psgApprovedBy: null, psgApprovedAt: null } : { twsApprovedById: null, twsApprovedBy: null, twsApprovedAt: null } });
  await logEvent(m.id, `Approval for ${co} taken back`, { id: userId, name: await personName(userId) });
  return { ok: true };
}

/** Who may see the month page: Finance (edit unless view-only), and the named approvers. */
export async function icViewer(userId: number, role: string, financeLevel: "full" | "view" | null) {
  const s = await icSettings();
  const approverFor: Co[] = [...(s.psgApprovers.includes(userId) ? ["PSG" as Co] : []), ...(s.twsApprovers.includes(userId) ? ["TWS" as Co] : [])];
  if (!financeLevel && !approverFor.length) return null;
  return { userId, canEdit: financeLevel === "full", approverFor, admin: role === "admin" };
}

/** The two companies' details for the statement. */
export async function parties() {
  const s = await icSettings();
  const one = async (id: number | null, fallback: string) => {
    const e = id ? await prisma.entity.findUnique({ where: { id }, include: { companyProfile: true } }) : null;
    const p = e?.companyProfile;
    return {
      name: p?.legalName || e?.name || fallback, shortName: e?.shortName ?? null,
      address: p?.registeredAddress || p?.tradingAddress || e?.address || null,
      companyNumber: p?.companyNumber ?? null, vatNumber: p?.vatNumber ?? null,
      logoUrl: e && (e.logoKey || e.logoData) ? `/api/entities/${e.id}/logo` : null,
    };
  };
  return { PSG: await one(s.psgEntityId, "Production Solutions Group"), TWS: await one(s.twsEntityId, "The Workshop Stoke") };
}

async function approverNames() {
  const s = await icSettings();
  const users = await prisma.user.findMany({ where: { id: { in: [...s.psgApprovers, ...s.twsApprovers] } }, select: { id: true, name: true, email: true } });
  const n = (ids: number[]) => ids.map(i => users.find(u => u.id === i)).filter(Boolean).map(u => u!.name || u!.email);
  return { PSG: n(s.psgApprovers), TWS: n(s.twsApprovers) };
}

/** Months waiting for this person's approval, for the Approvals page: drafts with lines where a company
 *  they approve for hasn't approved yet (and they haven't approved the other side). */
export async function icToApprove(userId: number) {
  const s = await icSettings();
  const mine: Co[] = [...(s.psgApprovers.includes(userId) ? ["PSG" as Co] : []), ...(s.twsApprovers.includes(userId) ? ["TWS" as Co] : [])];
  if (!mine.length) return [];
  const months = await prisma.icMonth.findMany({ where: { status: "draft" }, include: { lines: { select: { from: true, net: true, vat: true, excluded: true } } }, orderBy: { month: "asc" } });
  const out: { month: string; company: Co; net: string; draftedAt: Date }[] = [];
  for (const m of months) {
    if (!m.lines.some(l => !l.excluded)) continue;
    for (const c of mine) {
      const done = c === "PSG" ? m.psgApprovedAt : m.twsApprovedAt;
      const otherBy = c === "PSG" ? m.twsApprovedById : m.psgApprovedById;
      if (done || otherBy === userId) continue;
      const t = totals(m.lines);
      out.push({ month: m.month, company: c, net: t.owes ? `${t.owes} owes ${t.owes === "PSG" ? "TWS" : "PSG"} £${t.netDue.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "nothing to pay", draftedAt: m.draftedAt });
    }
  }
  return out;
}
