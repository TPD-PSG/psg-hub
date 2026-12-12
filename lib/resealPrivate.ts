// Moving sealed private details from the old key (AUTH_SECRET) to PRIVATE_SEAL_KEY (round 5 audit,
// 13 Dec 2026). Runs after each deploy once PRIVATE_SEAL_KEY is set; anything already moved is left alone.
// A value the old key can't open is left as it is (and reported), never blanked.
import { prisma } from "@/lib/prisma";
import { onOldKey, seal, unseal, type SealPurpose } from "@/lib/privateSeal";

export async function resealPrivate(): Promise<{ moved: number; unreadable: number }> {
  if (!process.env.PRIVATE_SEAL_KEY) return { moved: 0, unreadable: 0 };
  let moved = 0, unreadable = 0;
  const again = (v: string | null, p: SealPurpose): string | null | undefined => {
    if (!onOldKey(v)) return undefined; // nothing to do
    const plain = unseal(v, p);
    if (plain === null) { unreadable++; return undefined; }
    return seal(plain, p);
  };
  for (const r of await prisma.supplierBank.findMany({ select: { id: true, sortCode: true, accountNumber: true, updatedAt: true } })) {
    const sortCode = again(r.sortCode, "supplier-bank"), accountNumber = again(r.accountNumber, "supplier-bank");
    if (sortCode === undefined && accountNumber === undefined) continue;
    await prisma.supplierBank.update({ where: { id: r.id }, data: { ...(sortCode != null ? { sortCode } : {}), ...(accountNumber != null ? { accountNumber } : {}), updatedAt: r.updatedAt } });
    moved++;
  }
  for (const r of await prisma.crewPrivate.findMany({ select: { crewId: true, sealed: true, updatedAt: true } })) {
    const sealed = again(r.sealed, "crew-private");
    if (sealed == null) continue;
    await prisma.crewPrivate.update({ where: { crewId: r.crewId }, data: { sealed, updatedAt: r.updatedAt } });
    moved++;
  }
  for (const r of await prisma.recOnboarding.findMany({ where: { starterSealed: { not: null } }, select: { applicantId: true, starterSealed: true } })) {
    const starterSealed = again(r.starterSealed, "rec-starter");
    if (starterSealed == null) continue;
    await prisma.recOnboarding.update({ where: { applicantId: r.applicantId }, data: { starterSealed } });
    moved++;
  }
  for (const u of await prisma.user.findMany({ where: { OR: [{ totpSecret: { not: null } }, { totpPending: { not: null } }] }, select: { id: true, totpSecret: true, totpPending: true } })) {
    const totpSecret = again(u.totpSecret, "totp"), totpPending = again(u.totpPending, "totp");
    if (totpSecret == null && totpPending == null) continue;
    await prisma.user.update({ where: { id: u.id }, data: { ...(totpSecret != null ? { totpSecret } : {}), ...(totpPending != null ? { totpPending } : {}) } });
    moved++;
  }
  const wise = await prisma.setting.findUnique({ where: { key: "wise.privateKey" } });
  const wiseNew = wise ? again(wise.value, "wise-key") : undefined;
  if (wiseNew != null) { await prisma.setting.update({ where: { key: "wise.privateKey" }, data: { value: wiseNew } }); moved++; }
  return { moved, unreadable };
}
