// Home tidy-ups (14 Dec 2026): renewals and certificates on Home. Compliance register items the person looks
// after (admins: all they can see; staff: the ones they own) and their own H&S tickets (IPAF, first aid…),
// when expired or due within 30 days.
import { prisma } from "./prisma";
import { companyLimit } from "./companyScope";
import { keyDate } from "./complianceCore";

export const RENEWAL_DAYS = 30;

export type RenewalAlert = { key: string; version: string; href: string; text: string; at: string; late: boolean };

export async function renewalAlerts(viewer: { id: number; role: string }, now = new Date()): Promise<RenewalAlert[]> {
  if (viewer.role !== "admin" && viewer.role !== "member") return [];
  const soon = new Date(now.getTime() + RENEWAL_DAYS * 86400e3);
  const limit = viewer.role === "admin" ? null : await companyLimit(viewer.id);
  const [items, tickets] = await Promise.all([
    prisma.complianceItem.findMany({
      where: {
        archived: false,
        ...(viewer.role === "admin" ? {} : { ownerId: viewer.id }),
        ...(limit ? { OR: [{ entityId: null }, { entityId: { in: limit } }] } : {}),
        AND: [{ OR: [{ expiresAt: { lte: soon } }, { expiresAt: null, reviewAt: { lte: soon } }] }],
      },
      select: { id: true, name: true, expiresAt: true, reviewAt: true, entity: { select: { name: true, shortName: true } } },
      take: 30,
    }),
    prisma.hsTicket.findMany({ where: { userId: viewer.id, expiresAt: { not: null, lte: soon }, type: { archived: false } }, select: { id: true, title: true, expiresAt: true, type: { select: { name: true } } }, take: 20 }),
  ]);
  const day = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
  const out: RenewalAlert[] = [];
  for (const i of items) {
    const d = keyDate(i);
    if (!d) continue;
    const late = d < now, review = !i.expiresAt;
    const co = i.entity ? ` (${i.entity.shortName || i.entity.name})` : "";
    out.push({ key: `renewal:${i.id}`, version: d.toISOString(), href: "/compliance", late, at: d.toISOString(),
      text: late ? `${review ? "Review overdue" : "Expired"} ${day(d)}: ${i.name}${co}` : `${review ? "Review due" : "Renewal due"} ${day(d)}: ${i.name}${co}` });
  }
  for (const t of tickets) {
    const d = t.expiresAt!;
    const late = d < now;
    out.push({ key: `ticket:${t.id}`, version: d.toISOString(), href: "/health-safety/me", late, at: d.toISOString(),
      text: `Your ${t.title || t.type.name} ${late ? "ran out" : "runs out"} ${day(d)}` });
  }
  // Apps development stage 9 (16 Dec 2026): app renewals (domains, certificates, keys, backups…) for people who can
  // act in the apps, 30 days ahead and never due in a freeze week
  const me = await prisma.user.findUnique({ where: { id: viewer.id }, select: { role: true, permissions: true } });
  const { canManageApps } = await import("./permissions");
  if (me && canManageApps(me.role, me.permissions)) out.push(...await (await import("./devHealth")).appRenewalAlerts(now).catch(() => []));
  return out.sort((a, b) => (a.at < b.at ? -1 : 1));
}
