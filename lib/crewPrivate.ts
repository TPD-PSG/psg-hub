// Replacing TeamTrack, stage 1b (7 Dec 2026): loading, saving and logging a person's private details.
// The details are one encrypted JSON value; only the passport expiry is kept readable (for reminders).
import { prisma } from "@/lib/prisma";
import { seal, unseal } from "@/lib/privateSeal";
import { readPrivate, type PrivateDetails } from "@/lib/crewPrivateCore";

export const VIEWERS_KEY = "crewPrivateViewers";
/** A PM still sees medical and diet for this long after the job. */
export const PM_GRACE_DAYS = 30;

/** The Finance people an admin has named (user ids). */
export async function namedViewers(): Promise<number[]> {
  const s = await prisma.setting.findUnique({ where: { key: VIEWERS_KEY } });
  try {
    const v = JSON.parse(s?.value ?? "[]");
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}
export async function saveNamedViewers(ids: number[]) {
  const value = JSON.stringify([...new Set(ids)].sort((a, b) => a - b));
  await prisma.setting.upsert({ where: { key: VIEWERS_KEY }, update: { value }, create: { key: VIEWERS_KEY, value } });
}

/** Is this user the PM of a show or crew job the person is on (now, coming up, or in the last 30 days)? */
export async function isTheirPm(userId: number, crewId: number): Promise<boolean> {
  if (!userId) return false;
  const since = new Date(Date.now() - PM_GRACE_DAYS * 86_400_000);
  const show = await prisma.productionCrew.findFirst({
    where: { crewId, OR: [{ endDate: null }, { endDate: { gte: since } }], production: { team: { some: { userId } } } },
    select: { id: true },
  });
  if (show) return true;
  const job = await prisma.crewOffer.findFirst({
    where: {
      crewId, status: "booked", job: {
        date: { gte: since },
        OR: [{ createdById: userId }, { production: { team: { some: { userId } } } }, { hire: { createdById: userId } }],
      },
    },
    select: { id: true },
  });
  return !!job;
}

export async function loadPrivate(crewId: number): Promise<{ details: PrivateDetails; updatedAt: Date | null; updatedBy: string | null; unreadable: boolean }> {
  const row = await prisma.crewPrivate.findUnique({ where: { crewId }, include: { updatedBy: { select: { name: true } } } });
  if (!row) return { details: readPrivate(null), updatedAt: null, updatedBy: null, unreadable: false };
  const plain = unseal(row.sealed, "crew-private");
  return { details: readPrivate(plain), updatedAt: row.updatedAt, updatedBy: row.updatedBy?.name ?? null, unreadable: plain === null };
}

export async function savePrivate(crewId: number, userId: number, d: PrivateDetails) {
  const sealed = seal(JSON.stringify(d), "crew-private");
  const passportExpiry = d.passportExpiry ? new Date(`${d.passportExpiry}T00:00:00Z`) : null;
  await prisma.crewPrivate.upsert({
    where: { crewId },
    update: { sealed, passportExpiry, updatedById: userId || null },
    create: { crewId, sealed, passportExpiry, updatedById: userId || null },
  });
}

export async function logPrivate(crewId: number, userId: number, action: "viewed" | "viewed_medical" | "changed" | "link_sent", detail: string | null = null) {
  await prisma.crewPrivateLog.create({ data: { crewId, userId: userId || null, action, detail } });
}

export async function privateLog(crewId: number, take = 50) {
  const rows = await prisma.crewPrivateLog.findMany({ where: { crewId }, orderBy: { at: "desc" }, take, include: { user: { select: { name: true } } } });
  return rows.map(r => ({ at: r.at.toISOString(), who: r.user?.name ?? "Someone", action: r.action, detail: r.detail }));
}
