// Repeating invoices (13 Dec 2026, Toby: make a draft and tell Finance). Once an hour (instrumentation.ts)
// any whose date has come gets its draft sales invoice (lines copied, due on the client's terms), and
// Finance are told. Finance check, number and send it as usual. "Make it now" does the same by hand.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { logInvoice } from "@/lib/invoiceHistory";
import { saveLines } from "@/lib/salesInvoices";
import { dueFrom } from "@/lib/invoiceParties";
import { londonToday } from "@/lib/today";
import { cleanLines } from "@/lib/salesInvoiceCore";
import { EVERY, isEvery } from "@/lib/recurringCore";
import { catchUpRecurring } from "@/lib/recurringRun";

const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Makes one draft from a repeating invoice, dated `on`. Returns the new invoice's id. */
export async function makeRecurringDraft(id: number, on: Date, userId: number | null) {
  const r = await prisma.recurringInvoice.findUnique({ where: { id }, include: { client: { select: { id: true, name: true, paymentTermsDays: true } } } });
  if (!r) return null;
  let raw: unknown = [];
  try { raw = JSON.parse(r.lines); } catch { raw = []; }
  const lines = cleanLines(raw);
  if ("error" in lines || !lines.length) return null;
  const made = await prisma.companyInvoice.create({
    data: {
      type: "sales", status: "draft", party: r.client.name, clientId: r.client.id, entityId: r.entityId, description: r.description,
      reference: r.reference, production: r.production, issueDate: on, dueDate: dueFrom(on, r.client.paymentTermsDays, "sales"),
      recurringId: r.id, forWhat: `Repeating invoice (${EVERY[isEvery(r.every) ? r.every : "month"].toLowerCase()})`,
    },
    select: { id: true },
  });
  await saveLines(made.id, lines);
  await logInvoice(made.id, "created", userId, { detail: `Draft made by a repeating invoice (${fmtDay(on)})` });
  return made.id;
}

/** Everyone in Finance (for a company limit, those who can see it). */
async function financeIds(entityId: number | null) {
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  return users.filter(u => {
    if (u.role === "admin") return true;
    const p = parsePerms(u.permissions);
    if (!canAccess(p, "finance", u.role)) return false;
    const limit = p.entityIds ?? p.spaceEntityIds;
    return !Array.isArray(limit) || entityId == null || limit.map(Number).includes(entityId);
  }).map(u => u.id);
}

/** The hourly run: drafts for every repeating invoice whose date has come (catching up missed ones). */
export async function runRecurringInvoices(now = new Date()) {
  const today = new Date(`${londonToday(now)}T00:00:00Z`);
  const made = await catchUpRecurring(prisma as never, today, (id, on) => makeRecurringDraft(id, on, null));
  for (const m of made) {
    const n = m.invoiceIds.length;
    await notify(await financeIds(m.entityId), {
      title: `Repeating invoice ready to check: ${m.clientName}`,
      body: `${m.description}: ${n === 1 ? "a draft is" : `${n} drafts are`} in Sales to check, number and send.${m.ended ? " That was the last one." : ""}`,
      link: "/finance?tab=sales", kind: "recurring_invoice",
    });
  }
  return { made: made.reduce((s, m) => s + m.invoiceIds.length, 0) };
}
