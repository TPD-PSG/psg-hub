// Inter-company charges, stage 4 (11 Dec 2026): a month's dated steps, and taking approvals off when the
// month changes after one company has approved (Toby's plan: any edit after one approval resets it).
import { prisma } from "@/lib/prisma";
import { CO_SHORT, readPartner } from "@/lib/intercompanyCore";

export async function logEvent(monthId: number, text: string, by: { id?: number | null; name?: string | null } = {}, comment = false) {
  await prisma.icEvent.create({ data: { monthId, text, byId: by.id ?? null, byName: by.name ?? null, comment } });
}

/** Call after any change to a draft month's lines. what = the change, in words. */
export async function changed(monthId: number, what: string, byName: string | null) {
  const m = await prisma.icMonth.findUnique({ where: { id: monthId }, select: { partner: true, psgApprovedAt: true, twsApprovedAt: true, psgApprovedBy: true, twsApprovedBy: true } });
  if (!m || (!m.psgApprovedAt && !m.twsApprovedAt)) return;
  await prisma.icMonth.update({ where: { id: monthId }, data: { psgApprovedById: null, psgApprovedBy: null, psgApprovedAt: null, twsApprovedById: null, twsApprovedBy: null, twsApprovedAt: null } });
  const who = [m.psgApprovedAt && `${m.psgApprovedBy} (PSG)`, m.twsApprovedAt && `${m.twsApprovedBy} (${CO_SHORT[readPartner(m.partner)]})`].filter(Boolean).join(" and ");
  await logEvent(monthId, `Approval by ${who} taken off: ${what}`, { name: byName });
}
