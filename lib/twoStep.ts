// Two-step sign-in (13 Dec 2026, round 5 audit): every staff login (admins and members) signs in with
// their password and a 6-figure code from an authenticator app. The codes' maths is in lib/totpCore.ts.
import { prisma } from "@/lib/prisma";
import { seal, unseal } from "@/lib/privateSeal";
import { checkCode, needsTwoStep, newRecoveryCodes, newSecret, otpauthUrl, spendRecovery } from "@/lib/totpCore";

type TwoStepUser = { id: number; totpSecret: string | null; totpLastStep: number | null; totpRecovery: string | null };

/** Checks a typed code (or a recovery code) for someone with two-step on. Each code works once. */
export async function checkTwoStep(u: TwoStepUser, typed: string): Promise<boolean> {
  const t = String(typed ?? "").trim();
  if (/^\d{3}\s?\d{3}$/.test(t)) {
    const secret = unseal(u.totpSecret, "totp");
    if (!secret) return false;
    const step = checkCode(secret, t, u.totpLastStep);
    if (step == null) return false;
    // Claimed once only: a second sign-in with the same code at the same moment finds it used
    const claimed = await prisma.user.updateMany({ where: { id: u.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
    return claimed.count === 1;
  }
  const left = spendRecovery(u.totpRecovery, t);
  if (left == null) return false;
  const claimed = await prisma.user.updateMany({ where: { id: u.id, totpRecovery: u.totpRecovery }, data: { totpRecovery: left } });
  return claimed.count === 1;
}

/** Where someone is with it: on, needed (staff without it yet), and recovery codes left. */
export async function twoStepState(userId: number) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true, totpOnAt: true, totpRecovery: true } });
  if (!u) return null;
  let left = 0;
  try { left = (JSON.parse(u.totpRecovery ?? "[]") as string[]).length; } catch { /* none */ }
  return { on: !!u.totpOnAt, onAt: u.totpOnAt, needed: needsTwoStep(u.role), recoveryLeft: left, email: u.email };
}

/** Starts setting it up: a new secret (kept aside until they type a code from it) and its QR code. */
export async function startTwoStep(userId: number) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!u) return null;
  const secret = newSecret();
  await prisma.user.update({ where: { id: userId }, data: { totpPending: seal(secret, "totp") } });
  const url = otpauthUrl(secret, u.email);
  const QRCode = (await import("qrcode")).default;
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 });
  return { secret, url, qr };
}

/** Finishes setting it up with a code from the app: two-step is on, and ten recovery codes are shown once. */
export async function confirmTwoStep(userId: number, typed: string): Promise<{ codes: string[] } | { error: string }> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { totpPending: true } });
  const secret = unseal(u?.totpPending, "totp");
  if (!secret) return { error: "Start again: scan the QR code first" };
  const step = checkCode(secret, typed);
  if (step == null) return { error: "That code isn't right. Check the app's clock is set automatically, and type the code showing now." };
  const { codes, stored } = newRecoveryCodes();
  await prisma.user.update({ where: { id: userId }, data: { totpSecret: seal(secret, "totp"), totpPending: null, totpOnAt: new Date(), totpLastStep: step, totpRecovery: stored } });
  return { codes };
}

/** New recovery codes (the old ones stop working), with a code from the app. */
export async function newRecovery(userId: number, typed: string): Promise<{ codes: string[] } | { error: string }> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, totpSecret: true, totpLastStep: true, totpRecovery: true, totpOnAt: true } });
  if (!u?.totpOnAt) return { error: "Two-step sign-in isn't on" };
  if (!/^\d{3}\s?\d{3}$/.test(typed.trim()) || !(await checkTwoStep(u, typed))) return { error: "That code isn't right" };
  const { codes, stored } = newRecoveryCodes();
  await prisma.user.update({ where: { id: userId }, data: { totpRecovery: stored } });
  return { codes };
}

/** An admin clears it (a lost phone): they set it up again the next time they sign in. */
export async function resetTwoStep(userId: number) {
  await prisma.user.update({ where: { id: userId }, data: { totpSecret: null, totpPending: null, totpOnAt: null, totpLastStep: null, totpRecovery: null } });
}
