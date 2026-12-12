// Repeating invoices (13 Dec 2026): the hourly catch-up, taking the database and a draft-maker as
// parameters so the tests can run it without notifying anyone.
import { isEvery, nextAfter } from "./recurringCore.ts";

type Db = {
  recurringInvoice: {
    findMany: (a: object) => Promise<{ id: number; every: string; nextDate: Date; dayOfMonth?: number | null; endDate: Date | null; entityId: number | null; description: string; client: { name: string } }[]>;
    updateMany: (a: object) => Promise<{ count: number }>;
    update: (a: object) => Promise<unknown>;
  };
};
export type RecurringMade = { id: number; entityId: number | null; clientName: string; description: string; invoiceIds: number[]; ended: boolean };

/** Every repeating invoice whose date has come gets its draft(s), up to 12 missed ones each. */
export async function catchUpRecurring(db: Db, today: Date, makeDraft: (id: number, on: Date) => Promise<number | null>, only?: number[]) {
  const due = await db.recurringInvoice.findMany({ where: { active: true, nextDate: { lte: today }, ...(only ? { id: { in: only } } : {}) }, include: { client: { select: { name: true } } }, take: 200 });
  const out: RecurringMade[] = [];
  for (const r of due) {
    const every = isEvery(r.every) ? r.every : "month";
    const anchor = r.dayOfMonth ?? r.nextDate.getUTCDate(); // its own day, so the 31st doesn't drift to the 28th
    let next = r.nextDate, count = 0, ended = false;
    const ids: number[] = [];
    while (next.getTime() <= today.getTime() && count < 12) {
      if (r.endDate && next.getTime() > r.endDate.getTime()) { ended = true; break; }
      // Claim the date first, so two runs at once can't both make it
      const after = nextAfter(next, every, anchor);
      const claimed = await db.recurringInvoice.updateMany({ where: { id: r.id, nextDate: next }, data: { nextDate: after } });
      if (!claimed.count) break;
      const id = await makeDraft(r.id, next);
      if (id) ids.push(id);
      next = after; count++;
    }
    if (r.endDate && next.getTime() > r.endDate.getTime()) ended = true;
    if (!ids.length && !ended) continue;
    await db.recurringInvoice.update({ where: { id: r.id }, data: { ...(ids.length ? { lastMadeAt: new Date(), made: { increment: ids.length } } : {}), ...(ended ? { active: false } : {}) } });
    if (ids.length) out.push({ id: r.id, entityId: r.entityId, clientName: r.client.name, description: r.description, invoiceIds: ids, ended });
  }
  return out;
}
