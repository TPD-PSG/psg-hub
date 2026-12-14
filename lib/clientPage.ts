// A client's page, stage 2 (13 Dec 2026): their quotes and jobs, notes, files and an activity log of
// notes plus Hub events (quotes sent and decided, invoices issued and paid, deals won and lost, shows
// starting). Money summary for Finance only.
import { prisma } from "@/lib/prisma";
import { statementData } from "@/lib/aged";
import { openItems } from "@/lib/agedCore";
import { quoteTotals } from "@/lib/quotes";
import { paidSummary, taskTitleFrom, timeline, type ActivityEvent } from "@/lib/clientSummaryCore";
import { notify } from "@/lib/clientPortal";
import { fmtMoney } from "@/lib/format";

const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : "");

export const CLIENT_FILE_MAX = 25 * 1024 * 1024;
export const CLIENT_FILE_TYPES = new Set([
  "application/pdf", "image/jpeg", "image/png", "image/webp",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain", "text/csv", "message/rfc822", "application/vnd.ms-outlook",
]);

export async function clientNotes(clientId: number) {
  return prisma.clientNote.findMany({ where: { clientId }, orderBy: { at: "desc" }, take: 500, include: { user: { select: { id: true, name: true } }, tasks: { select: { id: true, status: true }, take: 1 } } });
}
export async function clientFiles(clientId: number) {
  const fs = await prisma.clientFile.findMany({
    where: { clientId }, orderBy: { createdAt: "desc" }, take: 500,
    select: { id: true, kind: true, name: true, mime: true, size: true, caption: true, createdAt: true, uploadedById: true, uploadedBy: { select: { id: true, name: true } } },
  });
  return fs.map(f => ({ ...f, url: `/api/client-files/${f.id}` }));
}

export async function clientExtras(clientId: number, finance: boolean, today = new Date()) {
  const [quotes, jobs, notes, files, deals, prods, invs] = await Promise.all([
    prisma.quote.findMany({
      where: { clientId }, orderBy: { createdAt: "desc" }, take: 200,
      select: { id: true, number: true, title: true, status: true, sentAt: true, decidedAt: true, validUntil: true, createdAt: true, vatRate: true, lines: { select: { quantity: true, unitCost: true, unitPrice: true, leaveOut: true } } },
    }),
    prisma.job.findMany({ where: { clientId }, orderBy: [{ startDate: "desc" }, { id: "desc" }], take: 200, select: { id: true, number: true, title: true, status: true, startDate: true, endDate: true } }),
    clientNotes(clientId),
    clientFiles(clientId),
    prisma.opportunity.findMany({ where: { clientId }, select: { id: true, title: true, stage: true, createdAt: true, activities: { where: { kind: "stage" }, select: { text: true, at: true }, orderBy: { at: "desc" }, take: 5 } } }),
    prisma.production.findMany({ where: { bdClientId: clientId, startDate: { not: null } }, select: { id: true, name: true, startDate: true } }),
    finance ? prisma.companyInvoice.findMany({ where: { type: "sales", clientId, number: { not: null }, status: { notIn: ["draft", "void"] } }, select: { id: true, number: true, kind: true, issueDate: true, paidAt: true, netAmount: true, vatAmount: true }, take: 500, orderBy: { issueDate: "desc" } }) : Promise.resolve([]),
  ]);

  const quoteRows = quotes.map(q => ({ id: q.id, number: q.number, title: q.title, status: q.status, sentAt: q.sentAt, decidedAt: q.decidedAt, validUntil: q.validUntil, createdAt: q.createdAt, total: quoteTotals(q.lines, q.vatRate).net }));

  let money = null as null | { owed: number; overdue: number; paidThisYear: number; avgDaysToPay: number | null; paidCount: number; avgDaysLate: number | null };
  if (finance) {
    const d = await statementData(clientId);
    if (d) {
      const open = openItems(d.items, today);
      money = { owed: open.total, overdue: r2(open.total - open.bands.not_due), ...paidSummary(d.items, today) };
    }
  }

  const ev: ActivityEvent[] = [
    ...notes.map(n => ({ at: iso(n.at), kind: n.kind, text: n.text, by: n.user?.name ?? null, byId: n.userId, noteId: n.id, task: n.tasks[0] ? (n.tasks[0].status === "done" ? "done" as const : "open" as const) : null })),
    ...quoteRows.flatMap(q => [
      q.sentAt && { at: iso(q.sentAt), kind: "quote", text: `Quote ${q.number} sent: ${q.title} (${fmtMoney(q.total)} + VAT)`, href: `/bd/quotes/${q.id}` },
      q.decidedAt && (q.status === "accepted" || q.status === "declined") && { at: iso(q.decidedAt), kind: "quote", text: `Quote ${q.number} ${q.status}: ${q.title}`, href: `/bd/quotes/${q.id}` },
    ].filter(Boolean) as ActivityEvent[]),
    ...deals.flatMap(o => [
      { at: iso(o.createdAt), kind: "deal", text: `Deal added: ${o.title}`, href: `/bd?deal=${o.id}` },
      ...o.activities.map(a => ({ at: iso(a.at), kind: "deal", text: `${o.title}: ${a.text}`, href: `/bd?deal=${o.id}` })),
    ]),
    ...prods.filter(p => p.startDate! <= today).map(p => ({ at: iso(p.startDate), kind: "show", text: `${p.name} started`, href: `/productions/${p.id}` })),
    ...invs.flatMap(i => [
      i.issueDate && { at: iso(i.issueDate), kind: "invoice", text: `${i.kind === "credit" ? "Credit note" : "Invoice"} ${i.number} issued: ${fmtMoney(r2(i.netAmount + i.vatAmount))}` },
      i.kind !== "credit" && i.paidAt && { at: iso(i.paidAt), kind: "paid", text: `Invoice ${i.number} paid` },
    ].filter(Boolean) as ActivityEvent[]),
  ];

  // Credit limit (13 Dec 2026): everyone sees whether they're over; Finance see the figures
  const cs = await creditStatus(clientId, today);
  const credit = cs ? (finance ? cs : { over: cs.over }) : null;
  const tasks = await clientTasks(clientId);
  return { quotes: quoteRows, jobs, files, money, activity: timeline(ev), credit, tasks }; // notes come in the activity (the client has its own "notes" text)
}

/** Whether a client owes more than their credit limit (13 Dec 2026). Null when they have no limit. */
export async function creditStatus(clientId: number, today = new Date()) {
  const c = await prisma.client.findUnique({ where: { id: clientId }, select: { creditLimit: true } });
  if (c?.creditLimit == null) return null;
  const d = await statementData(clientId);
  const owed = d ? openItems(d.items, today).total : 0;
  return { limit: c.creditLimit, owed, over: owed > c.creditLimit + 0.004 };
}

/**
 * A task from a client's note (13 Dec 2026): on My tasks for whoever it's given to (else the person adding
 * it), linked to the client and the note. They're told if it's someone else.
 */
export async function taskFromNote(clientId: number, noteId: number, t: { title?: unknown; assigneeUserId?: unknown; dueDate?: unknown }, byUserId: number | null) {
  const note = await prisma.clientNote.findFirst({ where: { id: noteId, clientId }, select: { text: true, client: { select: { name: true } } } });
  if (!note) return { error: "Not found" } as const;
  const title = (typeof t.title === "string" && t.title.trim() ? t.title.trim() : taskTitleFrom(note.text)).slice(0, 200);
  const who = Number(t.assigneeUserId) || byUserId;
  if (who && !(await prisma.user.count({ where: { id: who, role: { in: ["admin", "member"] } } }))) return { error: "Give the task to someone at PSG" } as const;
  const due = typeof t.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) ? new Date(t.dueDate) : null;
  const task = await prisma.task.create({
    data: { title, description: `${note.client.name}: ${note.text}`.slice(0, 4000), clientId, clientNoteId: noteId, assigneeUserId: who, dueDate: due, createdByUserId: byUserId },
    select: { id: true, title: true, dueDate: true, status: true, assigneeUser: { select: { id: true, name: true } } },
  });
  if (who && who !== byUserId) await notify([who], { title: "New task assigned to you", body: `${title} (${note.client.name})`, link: `/clients/${clientId}`, kind: "task_assigned" });
  return task;
}

/** A client's tasks still to do (13 Dec 2026), soonest due first. */
export async function clientTasks(clientId: number) {
  return prisma.task.findMany({
    where: { clientId, status: { not: "done" } }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "asc" }], take: 100,
    select: { id: true, title: true, dueDate: true, status: true, clientNoteId: true, assigneeUser: { select: { id: true, name: true } } },
  });
}
