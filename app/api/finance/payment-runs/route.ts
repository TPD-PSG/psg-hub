// Payment runs (6 Dec 2026). GET: the runs, newest first. POST { payOn, entityId (the bank account's company), note?, items: [{ invoiceId, amount? }] }
// makes a draft run of approved supplier invoices (amount blank = all that's left to pay).
import { closedBlock } from "@/lib/financeLock";
import { limitWhere } from "@/lib/financeScope";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDate } from "@/lib/parse";
import { askToApproveRun, checkItems, nextRunNumber, nextRunCode, bankGroup, keepWeeklyRuns, runName } from "@/lib/paymentRuns";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { canPayAlone } from "@/lib/approvalLimits";
import { r2 } from "@/lib/paymentRunCore";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  await keepWeeklyRuns().catch(e => console.error("[weekly runs]", e instanceof Error ? e.message : e)); // weekly runs (18 Dec 2026): up to date when the page opens
  // Filters (18 Dec 2026): ?entity=<id>&from=YYYY-MM-DD&to=YYYY-MM-DD on the pay day; the status filter is on the page
  const q = req.nextUrl.searchParams;
  const ent = Number(q.get("entity")), day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(q.get(k) ?? "") ? new Date(`${q.get(k)}T00:00:00Z`) : null);
  const from = day("from"), to = day("to");
  const runs = await prisma.paymentRun.findMany({
    where: {
      AND: [
        limitWhere(who.limit), // company limits (13 Dec 2026)
        Number.isInteger(ent) && ent > 0 ? { entityId: ent } : {},
        from || to ? { payOn: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {},
      ],
    },
    orderBy: [{ payOn: "desc" }, { id: "desc" }], take: 200,
    include: { entity: { select: { name: true } }, items: { select: { amount: true, remittanceSentAt: true, invoice: { select: { supplierId: true, party: true } } } } },
  });
  return NextResponse.json(runs.map(r => ({
    id: r.id, number: r.number, code: runName(r), status: r.status, approved: !!r.approvedAt, payOn: r.payOn, standing: r.standing, cutoffAt: r.cutoffAt, wise: !!r.wiseAt, paidAt: r.paidAt, entity: r.entity?.name ?? null, entityId: r.entityId, held: !!r.remitHeldAt,
    count: r.items.length, total: r2(r.items.reduce((s, i) => s + i.amount, 0)),
    suppliers: new Set(r.items.map(i => i.invoice.supplierId ?? i.invoice.party.toLowerCase())).size,
    remitted: new Set(r.items.filter(i => i.remittanceSentAt).map(i => i.invoice.supplierId ?? i.invoice.party.toLowerCase())).size,
  })));
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  // Made by someone who can pay alone: approved as it's made; anyone else's waits for another person (13 Dec 2026)
  const alone = await canPayAlone({ id: who.userId, role: who.admin ? "admin" : "member" });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const payOn = toDate(b.payOn);
  if (!payOn) return NextResponse.json({ error: "Pick the day you'll pay" }, { status: 400 });
  const lock = await closedBlock([payOn], who.admin); // closed books (round 5 audit)
  if (lock.error) return lock.error;
  // Paid from one bank account: stored as the company that holds it, so TWS and PSG never share a run
  const group = Number(b.entityId) > 0 ? await bankGroup(Number(b.entityId)) : null;
  if (!group) return NextResponse.json({ error: "Pick which bank account this run is paid from" }, { status: 400 });
  const entityId = group.id;
  if (who.limit !== null && !who.limit.includes(entityId)) return NextResponse.json({ error: "Your login can't see that company" }, { status: 403 });
  const raw = Array.isArray(b.items) ? b.items as Record<string, unknown>[] : [];
  const checked = await checkItems(raw.map(i => ({ invoiceId: Number(i.invoiceId), amount: i.amount == null || i.amount === "" ? null : Number(i.amount) })).filter(i => Number.isInteger(i.invoiceId)), entityId, null);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  for (let tries = 0; tries < 5; tries++) {
    try {
      const run = await prisma.paymentRun.create({ data: { number: await nextRunNumber(), ...(await nextRunCode(group.id)), payOn, entityId, note, createdById: who.userId, ...(alone ? { approvedById: who.userId, approvedAt: new Date() } : {}), items: { create: checked.items } } });
      if (!alone) await askToApproveRun(run.id);
      return NextResponse.json({ id: run.id, number: run.number }, { status: 201 });
    } catch (e) {
      // Two runs made at once took the same number (round 5 audit): try the next one
      if (!((e as { code?: string })?.code === "P2002" || /unique constraint/i.test(String((e as Error)?.message)))) throw e;
    }
  }
  return NextResponse.json({ error: "Couldn't number the run: try again" }, { status: 409 });
}
