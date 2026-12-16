// TWS materials approvers (16 Dec 2026, Toby: "it should be Rich or I"). Once an admin names them on the
// TWS Materials page, only these people are told about, and can approve or send back, a TWS materials PO over
// the approval limit, and only they finish (or cancel) a TWS stock take. Counters press Send for checking and
// the approvers are told. With nobody named, the old rules stay (Finance and admins for POs, workshop
// managers for stock takes).
import { prisma } from "@/lib/prisma";
import { isTwsEntity } from "@/lib/purchaseOrders";

const KEY = "twsMaterialsApprovers";

/** The named people (active staff only). Empty: nobody named yet, so the old rules apply. */
export async function materialsApprovers(): Promise<number[]> {
  const s = await prisma.setting.findUnique({ where: { key: KEY } });
  let ids: number[] = [];
  try { ids = (JSON.parse(s?.value ?? "[]") as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0); } catch { ids = []; }
  if (!ids.length) return [];
  const live = await prisma.user.findMany({ where: { id: { in: ids }, deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true } });
  return live.map(u => u.id);
}

export async function setMaterialsApprovers(raw: unknown): Promise<{ ids: number[] } | { error: string }> {
  if (!Array.isArray(raw)) return { error: "Pick who approves" };
  const want = [...new Set(raw.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 10);
  const ok = await prisma.user.findMany({ where: { id: { in: want }, deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true } });
  if (ok.length !== want.length) return { error: "Pick PSG staff with a Hub login" };
  await prisma.setting.upsert({ where: { key: KEY }, update: { value: JSON.stringify(want) }, create: { key: KEY, value: JSON.stringify(want) } });
  return { ids: want };
}

/** A PO raised for materials (not a crew booking's, a freelancer's or a staff build's). */
export const isMaterialPo = (po: { crewPlanId: number | null; crewId: number | null; buildStaffId: number | null }) => !po.crewPlanId && !po.crewId && !po.buildStaffId;

/** The named approvers when this company is TWS and someone is named; otherwise null (the old rules). */
export async function twsApproversFor(entityId: number | null | undefined): Promise<number[] | null> {
  if (!(await isTwsEntity(entityId))) return null;
  const ids = await materialsApprovers();
  return ids.length ? ids : null;
}

/** Names, for messages ("Only Rich Owen or Toby …"). */
export async function approverNames(ids: number[]) {
  const us = await prisma.user.findMany({ where: { id: { in: ids } }, select: { name: true, email: true } });
  const names = us.map(u => u.name?.split(" ")[0] || u.email.split("@")[0]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0] ?? "the named approvers";
}

/** Stock takes sent for checking that this person finishes (for Approvals). */
export async function takesWaitingFor(userId: number, role: string) {
  const takes = await prisma.stockTake.findMany({
    where: { status: "counting", sentForCheckAt: { not: null } },
    select: { id: true, number: true, section: true, sentForCheckAt: true, entityId: true, entity: { select: { name: true, slug: true } }, sentForCheckById: true },
    orderBy: { sentForCheckAt: "asc" }, take: 50,
  });
  const { isWorkshopManager } = await import("@/lib/workshopCalendar");
  const who = new Map((await prisma.user.findMany({ where: { id: { in: takes.map(t => t.sentForCheckById).filter((x): x is number => !!x) } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  const out = [];
  for (const t of takes) {
    const named = await twsApproversFor(t.entityId);
    if (named ? !named.includes(userId) : !(await isWorkshopManager(userId, role, t.entityId))) continue;
    out.push({
      text: `Check and finish stock take ${t.number}${t.section ? ` (${t.section})` : ""}`,
      detail: [t.entity.name, t.sentForCheckById && who.get(t.sentForCheckById) ? `sent by ${who.get(t.sentForCheckById)}` : null].filter(Boolean).join(" · ") || null,
      href: `/spaces/${t.entity.slug}/materials/stock-take/${t.id}`,
      at: t.sentForCheckAt!.toISOString(),
    });
  }
  return out;
}
