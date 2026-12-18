// Linking a TV by a short code (18 Dec 2026): see lib/tvPairingCore.ts for the codes themselves.
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { codeFrom, PAIR_MINUTES } from "@/lib/tvPairingCore";
export * from "@/lib/tvPairingCore";

/** A new code for a TV, with its secret device key. Clears out old codes first. */
export async function newPairing(now = new Date()) {
  await prisma.tvPairing.deleteMany({ where: { expiresAt: { lt: now } } });
  for (let i = 0; i < 8; i++) {
    const code = codeFrom(randomBytes(6));
    try {
      return await prisma.tvPairing.create({ data: { code, device: randomBytes(24).toString("base64url"), expiresAt: new Date(now.getTime() + PAIR_MINUTES * 60_000) } });
    } catch { /* that code is in use: try another */ }
  }
  throw new Error("No free code");
}

/** The TV asks if it has been linked: the screen's link once it has (then the code is used up), else null. */
export async function collect(device: string, now = new Date()) {
  const p = await prisma.tvPairing.findUnique({ where: { device }, include: { screen: { select: { token: true, active: true } } } });
  if (!p) return { gone: true as const };
  if (p.screen?.active) { await prisma.tvPairing.delete({ where: { id: p.id } }); return { token: p.screen.token }; }
  if (p.expiresAt < now) return { gone: true as const };
  return { waiting: true as const };
}

/** The code a TV is showing, by its device key (null if gone or out of date). */
export async function pairingFor(device: string, now = new Date()) {
  const p = await prisma.tvPairing.findUnique({ where: { device } });
  return p && p.expiresAt >= now ? p : null;
}
