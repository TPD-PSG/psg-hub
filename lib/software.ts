// Assets stage 6 (15 Dec 2026): software and subscriptions. Any staff can add and edit; costs are for
// Finance and directors (like book value). Renewals and leavers' seats come up in Waiting on you.
import { prisma } from "@/lib/prisma";
import { daysTo, monthly, parseSoftware, renewalState, SoftwareInputError, STARTING_LIST } from "@/lib/softwareCore";
import type { AssetViewer } from "@/lib/assetsServer";

const SEEDED = "assets.softwareSeeded";

const SELECT = {
  id: true, name: true, vendor: true, entityId: true, supplierId: true, cost: true, period: true, renewsOn: true, ownerId: true, status: true, cancelAfter: true, url: true, notes: true, updatedAt: true,
  seats: { where: { removedAt: null }, select: { id: true, userId: true, personName: true, addedAt: true }, orderBy: { personName: "asc" as const } },
} as const;

async function seedOnce() {
  if (await prisma.setting.findUnique({ where: { key: SEEDED } })) return;
  await prisma.setting.create({ data: { key: SEEDED, value: new Date().toISOString() } }).catch(() => null);
  const have = new Set((await prisma.software.findMany({ select: { name: true } })).map(s => s.name.toLowerCase()));
  for (const s of STARTING_LIST) if (!have.has(s.name.toLowerCase())) await prisma.software.create({ data: { ...s, notes: "Put in from the Assets plan: add the company, cost, renewal date and owner." } });
}

export async function softwareList(v: AssetViewer, now = new Date()) {
  await seedOnce();
  const rows = await prisma.software.findMany({ select: SELECT, orderBy: { name: "asc" } });
  const ids = [...new Set(rows.flatMap(r => [r.ownerId, ...r.seats.map(s => s.userId)]).filter((x): x is number => x != null))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, deactivatedAt: true } })).map(u => [u.id, u]));
  // Stage 10: what its Sage supplier's bills came to in the last 12 months (Finance and directors)
  const { supplierSpend } = await import("@/lib/assetSage");
  const spend = v.seeValue ? await supplierSpend([...new Set(rows.map(r => r.supplierId).filter((x): x is number => x != null))]) : new Map();
  const list = rows.map(r => ({
    ...r,
    cost: v.seeValue ? r.cost : null, monthly: v.seeValue ? monthly(r) : null,
    owner: r.ownerId ? users.get(r.ownerId)?.name || users.get(r.ownerId)?.email || null : null,
    renewal: r.status === "cancelled" ? "none" : renewalState(r.renewsOn, now),
    seats: r.seats.map(s => ({ ...s, leaver: s.userId != null && !!users.get(s.userId)?.deactivatedAt })),
    billed: r.supplierId && spend.has(r.supplierId) ? spend.get(r.supplierId)! : null,
  }));
  const live = list.filter(r => r.status !== "cancelled");
  return {
    list, seeValue: v.seeValue,
    missing: live.filter(r => !r.renewsOn || !r.ownerId).length,
    monthlyTotal: v.seeValue ? Math.round(live.reduce((t, r) => t + (r.monthly ?? 0), 0) * 100) / 100 : null,
  };
}

async function checkPeople(d: Record<string, unknown>) {
  if (d.ownerId && !(await prisma.user.count({ where: { id: d.ownerId as number, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) throw new SoftwareInputError("The owner must be on the PSG or TWS staff");
  if (d.entityId && !(await prisma.entity.count({ where: { id: d.entityId as number } }))) throw new SoftwareInputError("Pick a company");
  if (d.supplierId && !(await prisma.supplier.count({ where: { id: d.supplierId as number } }))) throw new SoftwareInputError("Pick a supplier");
}

export async function addSoftware(b: Record<string, unknown>, v: AssetViewer) {
  const d = parseSoftware(b, false, v.seeValue);
  await checkPeople(d);
  return prisma.software.create({ data: { ...(d as { name: string }), createdById: v.userId } });
}

export async function changeSoftware(id: number, b: Record<string, unknown>, v: AssetViewer) {
  const was = await prisma.software.findUnique({ where: { id }, select: { id: true, status: true, cancelAfter: true } });
  if (!was) return null;
  const d = parseSoftware(b, true, v.seeValue);
  if ((d.status ?? was.status) === "cancel_after" && !(d.cancelAfter !== undefined ? d.cancelAfter : was.cancelAfter)) throw new SoftwareInputError("Say what it's cancelled after (the switch-off)");
  await checkPeople(d);
  return prisma.software.update({ where: { id }, data: d });
}

export async function addSeat(softwareId: number, b: Record<string, unknown>) {
  if (!(await prisma.software.count({ where: { id: softwareId } }))) return null;
  let userId: number | null = null, personName = typeof b.personName === "string" ? b.personName.trim().slice(0, 120) : "";
  if (b.userId != null && b.userId !== "") {
    const u = await prisma.user.findUnique({ where: { id: Number(b.userId) || 0 }, select: { id: true, name: true, email: true } });
    if (!u) throw new SoftwareInputError("Pick someone on the Hub, or type a name");
    userId = u.id; personName = u.name || u.email;
  }
  if (!personName) throw new SoftwareInputError("Whose seat is it?");
  if (await prisma.softwareSeat.count({ where: { softwareId, removedAt: null, ...(userId ? { userId } : { personName }) } })) throw new SoftwareInputError(`${personName} already has a seat`);
  return prisma.softwareSeat.create({ data: { softwareId, userId, personName } });
}

export async function removeSeat(seatId: number) {
  const s = await prisma.softwareSeat.findUnique({ where: { id: seatId } });
  if (!s || s.removedAt) return null;
  return prisma.softwareSeat.update({ where: { id: seatId }, data: { removedAt: new Date() } });
}

/** A leaver's seats still to take off (for their handover). */
export function seatsHeldBy(userId: number) {
  return prisma.softwareSeat.findMany({ where: { userId, removedAt: null }, select: { id: true, software: { select: { name: true } } } });
}

/** For Waiting on you: renewals within 30 days (or passed) and leavers' seats, for the owner, or the admins when a tool has no owner. */
export async function softwareWaitingFor(userId: number, role: string, now = new Date()) {
  const rows = await prisma.software.findMany({
    where: { status: { not: "cancelled" }, OR: [{ ownerId: userId }, ...(role === "admin" ? [{ ownerId: null }] : [])] },
    select: { id: true, name: true, renewsOn: true, status: true, cancelAfter: true, seats: { where: { removedAt: null, userId: { not: null } }, select: { id: true, userId: true, personName: true } } },
  });
  const seatUsers = [...new Set(rows.flatMap(r => r.seats.map(s => s.userId!)))];
  const gone = new Set((await prisma.user.findMany({ where: { id: { in: seatUsers }, deactivatedAt: { not: null } }, select: { id: true } })).map(u => u.id));
  const items: { text: string; detail: string; at: string }[] = [];
  for (const r of rows) {
    const st = renewalState(r.renewsOn, now);
    if (st === "passed") items.push({ text: `${r.name}: put in its next renewal date`, detail: `It renewed on ${r.renewsOn!.toISOString().slice(0, 10)}`, at: r.renewsOn!.toISOString() });
    else if (st === "soon") {
      const n = daysTo(r.renewsOn!, now);
      items.push({ text: r.status === "cancel_after" ? `${r.name} renews in ${n} day${n === 1 ? "" : "s"}: cancel it in time?` : `${r.name} renews in ${n} day${n === 1 ? "" : "s"}`, detail: r.status === "cancel_after" ? `To cancel after: ${r.cancelAfter ?? "the switch-off"}` : "Check the seats and the price before it renews", at: r.renewsOn!.toISOString() });
    }
    for (const s of r.seats) if (gone.has(s.userId!)) items.push({ text: `Take ${s.personName}'s seat off ${r.name}`, detail: "They've left (deactivated in the Hub)", at: now.toISOString() });
  }
  return items;
}
