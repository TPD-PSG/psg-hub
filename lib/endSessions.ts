// Ending someone's sign-ins (13 Dec 2026, round 5 audit): after a password change, every browser that
// signed in before it is signed out (within 5 minutes, when the Hub next checks), and every phone app
// sign-in is ended.
import { prisma } from "@/lib/prisma";

export async function endSessions(userId: number) {
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { sessionsFrom: new Date() } }),
    prisma.appDevice.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), pushToken: null } }),
  ]);
}

/** A crew member's record is deleted: their crew app login goes too (signed out, can't sign in). */
export async function closeCrewLogin(userId: number | null) {
  if (!userId) return;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, deactivatedAt: true } });
  if (!u || u.role !== "crew" || u.deactivatedAt) return;
  await prisma.user.update({ where: { id: userId }, data: { deactivatedAt: new Date() } });
  await endSessions(userId);
}
