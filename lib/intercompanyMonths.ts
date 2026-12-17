// Inter-company charges, stage 2 (11 Dec 2026): each month's charges. Drafted from the rules on the 1st
// by the daily job (or by hand); one-off lines typed in with a note; lines say where they came from.
import { prisma } from "@/lib/prisma";
import { CO_NAME, CO_SHORT, EDITABLE, PARTNERS, calcLine, devLine, goodMonth, monthName, other, readPartner, ruleLine, totals, ukMonth, weeksIn, type Co, type Partner } from "@/lib/intercompanyCore";
import { syncFeeds } from "@/lib/intercompanyFeeds";
import { changed, logEvent } from "@/lib/intercompanyEvents";
import { approversFor, icSettings } from "@/lib/intercompany";
import { notify } from "@/lib/clientPortal";

export { EDITABLE };


/** A month of a pair, for findUnique. */
export const mp = (month: string, partner: Partner = "TWS") => ({ month_partner: { month, partner } });

/** Lines from today's rules of the pair that make a set amount each month. */
async function linesFromRules(partner: Partner) {
  const rules = await prisma.icRule.findMany({ where: { archived: false, partner }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  return rules.map(r => ruleLine({ ...r, kind: r.kind as never, from: r.from as Co })).filter(l => l != null);
}

/** The pair's build-week lines for a month (Apps development stage 7): each dev rule's planned weeks on the dev
 *  schedule that start in the month, × its weekly rate. Pencilled weeks don't count. */
export async function devLinesFor(month: string, partner: Partner) {
  const rules = await prisma.icRule.findMany({ where: { archived: false, partner, kind: "dev" }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  if (!rules.length) return [];
  const apps = await prisma.devApp.findMany({ where: { key: { in: rules.map(r => r.appKey).filter((k): k is string => !!k) } }, select: { id: true, key: true, name: true } });
  const blocks = await prisma.devScheduleBlock.findMany({ where: { appId: { in: apps.map(a => a.id) }, kind: "planned", weekStart: { startsWith: month + "-" } }, select: { appId: true, weekStart: true } });
  return rules.flatMap(r => {
    const app = apps.find(a => a.key === r.appKey);
    if (!app) return [];
    const l = devLine(r, weeksIn(month, blocks.filter(b => b.appId === app.id).map(b => b.weekStart)), app.name);
    return l ? [l] : [];
  });
}

/** Keeps a draft month's build-week lines in step with the dev schedule and the rules (a draft only). */
export async function syncDev(monthId: number, by: string | null = null) {
  const m = await prisma.icMonth.findUnique({ where: { id: monthId }, include: { lines: { where: { source: "dev" } } } });
  if (!m || !EDITABLE.has(m.status)) return { changed: false };
  const want = await devLinesFor(m.month, readPartner(m.partner));
  const same = want.length === m.lines.length && want.every(w => m.lines.some(l => l.sourceKey === w.sourceKey && l.net === w.net && l.detail === w.detail && l.vatRate === w.vatRate && l.name === w.name));
  if (same) return { changed: false };
  await prisma.$transaction([
    prisma.icLine.deleteMany({ where: { monthId, source: "dev" } }),
    prisma.icLine.createMany({ data: want.map(l => ({ ...l, monthId, createdBy: by })) }),
  ]);
  await logEvent(monthId, "Build weeks updated from the Apps dev schedule", { name: by });
  await changed(monthId, "build weeks changed", by);
  return { changed: true };
}

/** Makes the month's draft for a pair if it isn't there yet. by = a person's name, or null for the daily job. */
export async function draftMonth(month: string, by: string | null, partner: Partner = "TWS") {
  const had = await prisma.icMonth.findUnique({ where: mp(month, partner) });
  if (had) return { month: had, made: false };
  const lines = [...(await linesFromRules(partner)), ...(await devLinesFor(month, partner))];
  try {
    const m = await prisma.icMonth.create({ data: { month, partner, draftedBy: by, lines: { create: lines.map(l => ({ ...l, createdBy: by })) } } });
    await logEvent(m.id, by ? "Drafted from the rules" : "Drafted from the rules by the Hub", { name: by });
    return { month: m, made: true };
  } catch (e) {
    // two drafts at once: the other one won
    if (e instanceof Error && e.message.includes("Unique constraint")) return { month: (await prisma.icMonth.findUnique({ where: mp(month, partner) }))!, made: false };
    throw e;
  }
}

/** The daily job: this UK month's draft for each pair with rules, made on the 1st (or the first run after, if one
 *  is missed). Returns the PSG ↔ TWS one (null if it has no rules), as before. */
export async function dailyDraft(now: Date = new Date()) {
  let tws: Awaited<ReturnType<typeof draftMonth>> | null = null;
  for (const partner of PARTNERS) {
    // nothing set up yet: no empty months
    if (!(await prisma.icRule.count({ where: { archived: false, partner } }))) continue;
    const r = await draftMonth(ukMonth(now), null, partner);
    await syncFeeds(r.month.month, now, partner);
    await syncDev(r.month.id);
    if (partner === "TWS") tws = r;
  }
  return tws;
}

/** Puts the rule lines back as today's rules say (a draft only). One-offs and bills stay. */
export async function redraft(month: string, by: string, partner: Partner = "TWS") {
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner) });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (!EDITABLE.has(m.status)) return { error: "This month is approved, so it can't change", status: 409 };
  const lines = [...(await linesFromRules(partner)), ...(await devLinesFor(month, partner))];
  await prisma.$transaction([
    prisma.icLine.deleteMany({ where: { monthId: m.id, source: { in: ["rule", "dev"] } } }),
    prisma.icLine.createMany({ data: lines.map(l => ({ ...l, monthId: m.id, createdBy: by })) }),
    prisma.icMonth.update({ where: { id: m.id }, data: { draftedAt: new Date(), draftedBy: by } }),
  ]);
  await logEvent(m.id, "Redrafted from the rules", { name: by });
  await changed(m.id, "redrafted from the rules", by);
  return { ok: true };
}

/** A one-off line, typed in with a note. */
export async function addOneOff(month: string, b: Record<string, unknown>, by: string, partner: Partner = "TWS") {
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner) });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (!EDITABLE.has(m.status)) return { error: "This month is approved, so it can't change", status: 409 };
  const from = b.from as Co;
  if (from !== "PSG" && from !== partner) return { error: "Say which company charges" };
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
  await logEvent(m.id, `One-off added: ${name}, ${from} charges ${money(c.net)}`, { name: by });
  await changed(m.id, `one-off "${name}" added`, by);
  return { line };
}

/** Takes a line off a draft. A one-off is deleted. A bill, Sage row or ad spend is kept, left out of the
 *  totals, so the feeds don't add it again (and it can be put back). Rule lines change with the rule. */
export async function removeLine(id: number, by: string) {
  const l = await prisma.icLine.findUnique({ where: { id }, include: { month: { select: { status: true } } } });
  if (!l) return { error: "That line isn't there any more", status: 404 };
  if (!EDITABLE.has(l.month.status)) return { error: "This month is approved, so it can't change", status: 409 };
  if (l.source === "rule" || l.source === "dev") return { error: l.source === "dev" ? "Build weeks follow the Apps dev schedule: change the schedule or the rule" : "Lines from a rule change with the rule: change or remove the rule, then redraft", status: 400 };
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
export async function monthView(month: string, partner: Partner = "TWS") {
  if (!goodMonth(month)) return null;
  // new bills and ad spend first, so what's shown is up to date (this month's draft only)
  await syncFeeds(month, new Date(), partner);
  const had = await prisma.icMonth.findUnique({ where: mp(month, partner), select: { id: true } });
  if (had) await syncDev(had.id);
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner), include: { lines: { orderBy: [{ source: "asc" }, { id: "asc" }] }, events: { orderBy: { at: "desc" } } } });
  const months = await prisma.icMonth.findMany({ where: { partner }, orderBy: { month: "desc" }, select: { month: true, status: true } });
  if (!m) return { month, partner, drafted: false as const, months, current: ukMonth() };
  const order = ["staff", "mgmt", "fixed", "storage", "bill", "ads", "mkt_team", "mkt_tool", "dev", "oneoff"];
  const lines = [...m.lines].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.id - b.id);
  return {
    month, partner, drafted: true as const, months, current: ukMonth(),
    id: m.id, status: m.status, draftedAt: m.draftedAt, draftedBy: m.draftedBy, editable: EDITABLE.has(m.status),
    lines, totals: totals(lines, partner),
    approvals: {
      PSG: m.psgApprovedAt ? { by: m.psgApprovedBy, byId: m.psgApprovedById, at: m.psgApprovedAt } : null,
      [partner]: m.twsApprovedAt ? { by: m.twsApprovedBy, byId: m.twsApprovedById, at: m.twsApprovedAt } : null,
    } as Partial<Record<Co, { by: string | null; byId: number | null; at: Date } | null>>,
    approvedAt: m.approvedAt, dueDate: m.dueDate,
    finance: {
      sentAt: m.sentAt, sentBy: m.sentBy, taskId: m.taskId,
      numbers: { psgSalesNo: m.psgSalesNo, twsPurchaseNo: m.twsPurchaseNo, twsSalesNo: m.twsSalesNo, psgPurchaseNo: m.psgPurchaseNo, contraRef: m.contraRef },
      invoicedAt: m.invoicedAt, invoicedBy: m.invoicedBy, paidAt: m.paidAt, paidBy: m.paidBy, paidNote: m.paidNote,
      late: isLate(m),
    },
    approvers: await approverNames(partner),
    events: m.events.map(e => ({ id: e.id, at: e.at, by: e.byName, text: e.text, comment: e.comment })),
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
export async function approve(month: string, co: Co, userId: number, partner: Partner = "TWS") {
  if (co !== "PSG" && co !== partner) return { error: "That company isn't part of this month", status: 400 };
  const s = await icSettings();
  const list = approversFor(s, co);
  if (!list.includes(userId)) return { error: `You're not one of ${CO_SHORT[co]}'s approvers`, status: 403 };
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner), include: { lines: true } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (m.status !== "draft") return { error: "This month is already approved", status: 409 };
  const mine = co === "PSG" ? m.psgApprovedAt : m.twsApprovedAt;
  if (mine) return { error: `${CO_SHORT[co]} has already approved it`, status: 409 };
  const otherBy = co === "PSG" ? m.twsApprovedById : m.psgApprovedById;
  if (otherBy === userId) return { error: "You've approved it for the other company: a different person approves for each", status: 409 };
  if (!m.lines.some(l => !l.excluded)) return { error: "There's nothing on this month to approve", status: 400 };
  const name = await personName(userId);
  const now = new Date();
  const data = co === "PSG" ? { psgApprovedById: userId, psgApprovedBy: name, psgApprovedAt: now } : { twsApprovedById: userId, twsApprovedBy: name, twsApprovedAt: now };
  const both = co === "PSG" ? !!m.twsApprovedAt : !!m.psgApprovedAt;
  const t = totals(m.lines, partner);
  const due = new Date(now.getTime() + s.payByDays * DAY_MS);
  // only if nothing changed it meanwhile (a change takes the other approval off)
  const done = await prisma.icMonth.updateMany({
    where: { id: m.id, status: "draft", psgApprovedAt: m.psgApprovedAt, twsApprovedAt: m.twsApprovedAt },
    data: { ...data, ...(both ? { status: "approved", approvedAt: now, dueDate: due } : {}) },
  });
  if (!done.count) return { error: "The month changed while you were approving: have another look", status: 409 };
  await logEvent(m.id, `Approved for ${CO_SHORT[co]} (net ${t.owes ? `${CO_SHORT[t.owes]} owes ${CO_SHORT[other(t.owes, partner)]} ${money(t.netDue)}` : "nil"})`, { id: userId, name });
  if (both) await logEvent(m.id, `Approved by both companies: locked. Net due by ${due.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })}`, { id: userId, name });
  return { ok: true, approved: both };
}

/** Takes back your own approval, while the other company hasn't approved yet. */
export async function unapprove(month: string, co: Co, userId: number, partner: Partner = "TWS") {
  if (co !== "PSG" && co !== partner) return { error: "That company isn't part of this month", status: 400 };
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner) });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (m.status !== "draft") return { error: "Both companies have approved, so it's locked", status: 409 };
  const by = co === "PSG" ? m.psgApprovedById : m.twsApprovedById;
  if (by !== userId) return { error: "Only the person who approved can take it back", status: 403 };
  await prisma.icMonth.update({ where: { id: m.id }, data: co === "PSG" ? { psgApprovedById: null, psgApprovedBy: null, psgApprovedAt: null } : { twsApprovedById: null, twsApprovedBy: null, twsApprovedAt: null } });
  await logEvent(m.id, `Approval for ${CO_SHORT[co]} taken back`, { id: userId, name: await personName(userId) });
  return { ok: true };
}

/** Who may see the month page: Finance (edit unless view-only), and the named approvers. */
export async function icViewer(userId: number, role: string, financeLevel: "full" | "view" | null) {
  const s = await icSettings();
  const approverFor = (["PSG", "TWS", "TKN"] as Co[]).filter(c => approversFor(s, c).includes(userId));
  if (!financeLevel && !approverFor.length) return null;
  return { userId, canEdit: financeLevel === "full", approverFor, admin: role === "admin" };
}

/** A comment on a month (17 Dec 2026, Rich: a way to query the charges). Anyone who can see the month,
 *  at any status. It goes in the History, and Finance and both companies' approvers are told (not the writer). */
export async function addComment(month: string, text: unknown, userId: number, partner: Partner = "TWS") {
  const t = typeof text === "string" ? text.trim().slice(0, 2000) : "";
  if (!t) return { error: "Write the comment first", status: 400 };
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner), select: { id: true, month: true } });
  if (!m) return { error: "This month hasn't been drafted yet", status: 404 };
  const name = await personName(userId);
  await logEvent(m.id, t, { id: userId, name }, true);
  const s = await icSettings();
  const pair = partner === "TWS" ? "" : ` (PSG ↔ ${CO_SHORT[partner]})`;
  await notify([s.financeUserId, ...approversFor(s, "PSG"), ...approversFor(s, partner)].filter(id => id && id !== userId),
    { title: `${name} commented on inter-company ${monthName(month)}${pair}`, body: t.length > 200 ? `${t.slice(0, 197)}…` : t, link: icLink(month, partner), kind: "intercompany_comment" });
  return { ok: true };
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
  return { PSG: await one(s.psgEntityId, CO_NAME.PSG), TWS: await one(s.twsEntityId, CO_NAME.TWS), TKN: await one(s.tknEntityId, CO_NAME.TKN) };
}

async function approverNames(partner: Partner = "TWS") {
  const s = await icSettings();
  const theirs = approversFor(s, partner);
  const users = await prisma.user.findMany({ where: { id: { in: [...s.psgApprovers, ...theirs] } }, select: { id: true, name: true, email: true } });
  const n = (ids: number[]) => ids.map(i => users.find(u => u.id === i)).filter(Boolean).map(u => u!.name || u!.email);
  return { PSG: n(s.psgApprovers), [partner]: n(theirs) } as Partial<Record<Co, string[]>>;
}

/** Months waiting for this person's approval, for the Approvals page: drafts with lines where a company
 *  they approve for hasn't approved yet (and they haven't approved the other side). */
export async function icToApprove(userId: number) {
  const s = await icSettings();
  const mineAll = (["PSG", "TWS", "TKN"] as Co[]).filter(c => approversFor(s, c).includes(userId));
  if (!mineAll.length) return [];
  const months = await prisma.icMonth.findMany({ where: { status: "draft" }, include: { lines: { select: { from: true, net: true, vat: true, excluded: true } } }, orderBy: { month: "asc" } });
  const out: { month: string; partner: Partner; company: string; net: string; draftedAt: Date }[] = [];
  for (const m of months) {
    if (!m.lines.some(l => !l.excluded)) continue;
    const partner = readPartner(m.partner);
    const mine = mineAll.filter(c => c === "PSG" || c === partner);
    for (const c of mine) {
      const done = c === "PSG" ? m.psgApprovedAt : m.twsApprovedAt;
      const otherBy = c === "PSG" ? m.twsApprovedById : m.psgApprovedById;
      if (done || otherBy === userId) continue;
      const t = totals(m.lines, partner);
      // PSG ↔ TWS months read as before; a Ticketnest Ltd month says which pair it is
      const company = partner === "TWS" ? c : `${CO_SHORT[c]} (PSG ↔ ${CO_SHORT[partner]})`;
      out.push({ month: m.month, partner, company, net: t.owes ? `${CO_SHORT[t.owes]} owes ${CO_SHORT[other(t.owes, partner)]} £${t.netDue.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "nothing to pay", draftedAt: m.draftedAt });
    }
  }
  return out;
}

// ── Send to finance, invoiced, paid (stage 5) ────────────────────────────────

/** A month's page for the approvers: PSG ↔ TWS months keep their old address. */
export const icLink = (month: string, partner: Partner = "TWS") => `/intercompany?month=${month}${partner === "TWS" ? "" : `&with=${partner}`}`;

const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

/** Unpaid after its due date (the due date's whole day counts). */
export function isLate(m: { status: string; dueDate: Date | null; paidAt: Date | null }, now = new Date()) {
  if (!m.dueDate || m.paidAt || m.status === "paid" || m.status === "draft") return false;
  return ukMonthDay(now) > ukMonthDay(m.dueDate);
}
const ukMonthDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** Which invoices a month needs: one each way only if that way has charges; a contra if both do. */
export function needs(lines: { from: string; net: number; vat: number; excluded?: boolean }[], partner: Partner = "TWS") {
  const t = totals(lines, partner);
  return { psg: t.psg.count > 0, tws: t.tws.count > 0, contra: t.psg.count > 0 && t.tws.count > 0 };
}

/** Both approved → a task for the named finance person with the breakdown and a link to the month
 *  and its statement. Finance editors or the named approvers. */
export async function sendToFinance(month: string, userId: number, partner: Partner = "TWS") {
  const s = await icSettings();
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner), include: { lines: true } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (m.status === "draft") return { error: "Both companies have to approve it first", status: 409 };
  if (m.status !== "approved") return { error: "It's already with finance", status: 409 };
  if (!s.financeUserId) return { error: "No finance person is set: an admin picks one on the Rules page", status: 400 };
  const name = await personName(userId);
  const lines = m.lines.filter(l => !l.excluded);
  const t = totals(lines, partner);
  const n = needs(lines, partner);
  const P = CO_SHORT[partner];
  const side = (c: Co) => {
    const ls = lines.filter(l => l.from === c);
    const tt = c === "PSG" ? t.psg : t.tws;
    return [`${CO_SHORT[c]} charges ${CO_SHORT[other(c, partner)]}: ${money(tt.net)} + VAT ${money(tt.vat)} = ${money(tt.gross)}`, ...ls.map(l => `  · ${l.name}${l.detail ? ` (${l.detail})` : ""}: ${money(l.net)} + VAT ${money(l.vat)}`)].join("\n");
  };
  const link = icLink(month, partner);
  const raise = [
    n.psg && `- In PSG's Sage: a sales invoice to ${P} for ${money(t.psg.gross)}. In ${P}'s Sage: the same as a purchase invoice.`,
    n.tws && `- In ${P}'s Sage: a sales invoice to PSG for ${money(t.tws.gross)}. In PSG's Sage: the same as a purchase invoice.`,
    n.contra && "- A contra in each Sage so only the net is paid.",
  ].filter(Boolean).join("\n");
  const pair = partner === "TWS" ? "" : ` (PSG ↔ ${CO_NAME[partner]})`;
  const description = [
    `Inter-company charges for ${monthName(month)}${pair}, approved by ${m.psgApprovedBy} (PSG) and ${m.twsApprovedBy} (${P}).`,
    "", side("PSG"), "", side(partner), "",
    t.owes ? `Net: ${CO_SHORT[t.owes]} pays ${CO_SHORT[other(t.owes, partner)]} ${money(t.netDue)}${m.dueDate ? `, by ${longDay(m.dueDate)}` : ""}.` : "Net: nothing to pay.",
    "", "Raise:", raise, "",
    `The statement PDF and every line are on the month: ${link}. Tick Invoiced there with the invoice numbers, then Net paid.`,
  ].join("\n");
  const now = new Date();
  // only once, even if pressed twice
  const done = await prisma.icMonth.updateMany({ where: { id: m.id, status: "approved" }, data: { status: "sent", sentAt: now, sentBy: name } });
  if (!done.count) return { error: "It's already with finance", status: 409 };
  const task = await prisma.task.create({
    data: {
      title: `Invoice the inter-company charges for ${monthName(month)}${pair}`.slice(0, 200), description,
      assigneeUserId: s.financeUserId, priority: "high", dueDate: m.dueDate, createdByUserId: userId,
    },
  });
  await prisma.icMonth.update({ where: { id: m.id }, data: { taskId: task.id } });
  const fin = await personName(s.financeUserId);
  await logEvent(m.id, `Sent to finance: a task for ${fin}`, { id: userId, name });
  await notify([s.financeUserId], { title: `Invoice the inter-company charges for ${monthName(month)}${pair}`, body: t.owes ? `Net ${money(t.netDue)}, ${CO_SHORT[t.owes]} pays ${CO_SHORT[other(t.owes, partner)]}` : "Nothing to pay", link, kind: "task_assigned" });
  return { ok: true, taskId: task.id };
}

type Numbers = Record<string, unknown>;
const clean = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 60) : "");

/** Finance ticks Invoiced with the numbers of what was raised (only the ones the month needs).
 *  Can be done again to correct a number, until it's paid. */
export async function markInvoiced(month: string, b: Numbers, userId: number, partner: Partner = "TWS") {
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner), include: { lines: true } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (m.status !== "sent" && m.status !== "invoiced") return { error: m.status === "paid" ? "It's already paid" : "Send it to finance first", status: 409 };
  const n = needs(m.lines.filter(l => !l.excluded), partner);
  const P = CO_SHORT[partner];
  const v = { psgSalesNo: clean(b.psgSalesNo), twsPurchaseNo: clean(b.twsPurchaseNo), twsSalesNo: clean(b.twsSalesNo), psgPurchaseNo: clean(b.psgPurchaseNo), contraRef: clean(b.contraRef) };
  const missing = [
    n.psg && !v.psgSalesNo && "PSG's sales invoice", n.psg && !v.twsPurchaseNo && `${P}'s purchase invoice`,
    n.tws && !v.twsSalesNo && `${P}'s sales invoice`, n.tws && !v.psgPurchaseNo && "PSG's purchase invoice",
    n.contra && !v.contraRef && "the contra",
  ].filter(Boolean);
  if (missing.length) return { error: `Add the number for ${missing.join(", ")}`, status: 400 };
  const name = await personName(userId);
  const again = m.status === "invoiced";
  await prisma.icMonth.update({
    where: { id: m.id },
    data: {
      psgSalesNo: n.psg ? v.psgSalesNo : null, twsPurchaseNo: n.psg ? v.twsPurchaseNo : null,
      twsSalesNo: n.tws ? v.twsSalesNo : null, psgPurchaseNo: n.tws ? v.psgPurchaseNo : null, contraRef: n.contra ? v.contraRef : null,
      status: "invoiced", ...(again ? {} : { invoicedAt: new Date(), invoicedBy: name }),
    },
  });
  const nums = [n.psg && `PSG sales ${v.psgSalesNo}, ${P} purchase ${v.twsPurchaseNo}`, n.tws && `${P} sales ${v.twsSalesNo}, PSG purchase ${v.psgPurchaseNo}`, n.contra && `contra ${v.contraRef}`].filter(Boolean).join("; ");
  await logEvent(m.id, `${again ? "Invoice numbers changed" : "Invoiced"}: ${nums}`, { id: userId, name });
  return { ok: true };
}

/** Finance ticks the net paid (or settled, when nothing moves). Closes the finance task. */
export async function markPaid(month: string, note: unknown, userId: number, partner: Partner = "TWS") {
  const m = await prisma.icMonth.findUnique({ where: mp(month, partner), include: { lines: true } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (m.status !== "invoiced") return { error: m.status === "paid" ? "It's already paid" : "Tick it invoiced first", status: 409 };
  const name = await personName(userId);
  const now = new Date();
  const t = totals(m.lines.filter(l => !l.excluded), partner);
  const late = isLate(m, now);
  await prisma.icMonth.update({ where: { id: m.id }, data: { status: "paid", paidAt: now, paidBy: name, paidNote: clean(note) || null } });
  if (m.taskId) await prisma.task.updateMany({ where: { id: m.taskId, status: { not: "done" } }, data: { status: "done", doneAt: now, doneByName: name } });
  await logEvent(m.id, `${t.owes ? `Net paid: ${CO_SHORT[t.owes]} paid ${CO_SHORT[other(t.owes, partner)]} ${money(t.netDue)}` : "Settled: nothing to pay"}${late ? " (late)" : ""}${clean(note) ? `. ${clean(note)}` : ""}`, { id: userId, name });
  return { ok: true };
}

/** Daily: tell the finance person (once) about each month now past its due date unpaid. */
export async function dailyLate(now = new Date()) {
  const s = await icSettings();
  const months = await prisma.icMonth.findMany({ where: { status: { in: ["approved", "sent", "invoiced"] }, dueDate: { not: null }, lateToldAt: null } });
  let told = 0;
  for (const m of months) {
    if (!isLate(m, now)) continue;
    await prisma.icMonth.update({ where: { id: m.id }, data: { lateToldAt: now } });
    await logEvent(m.id, `Late: the net was due by ${longDay(m.dueDate!)}`);
    const partner = readPartner(m.partner);
    if (s.financeUserId) await notify([s.financeUserId], { title: `Inter-company ${monthName(m.month)}${partner === "TWS" ? "" : ` (PSG ↔ ${CO_SHORT[partner]})`} is late`, body: `The net was due by ${longDay(m.dueDate!)}`, link: icLink(m.month, partner), kind: "invoice_due" });
    told++;
  }
  return { told };
}

// ── Past months (stage 6) ────────────────────────────────────────────────────

/** Every drafted month of a pair, newest first, with its totals, status, approvals, invoice numbers and late flag. */
export async function pastMonths(now = new Date(), partner: Partner = "TWS") {
  const months = await prisma.icMonth.findMany({ where: { partner }, orderBy: { month: "desc" }, include: { lines: { select: { from: true, net: true, vat: true, excluded: true } } } });
  return months.map(m => {
    const t = totals(m.lines, partner);
    return {
      month: m.month, partner, status: m.status, totals: t,
      approvals: { PSG: m.psgApprovedAt ? { by: m.psgApprovedBy, at: m.psgApprovedAt } : null, [partner]: m.twsApprovedAt ? { by: m.twsApprovedBy, at: m.twsApprovedAt } : null },
      dueDate: m.dueDate, sentAt: m.sentAt, invoicedAt: m.invoicedAt, paidAt: m.paidAt,
      numbers: { psgSalesNo: m.psgSalesNo, twsPurchaseNo: m.twsPurchaseNo, twsSalesNo: m.twsSalesNo, psgPurchaseNo: m.psgPurchaseNo, contraRef: m.contraRef },
      late: isLate(m, now),
    };
  });
}
