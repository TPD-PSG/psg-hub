// PSG Hub and TWS Hub phone apps, stage 1 (9 Dec 2026, docs/APP_PLAN.md): signing a phone in with an
// emailed code, the phone's own long-lived token, and turning that token into the same session the
// website uses, so every Hub API works for the app with the same permission checks.
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { isReviewEmail, reviewCodeMatches } from "@/lib/appReview";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { checkTwoStep } from "@/lib/twoStep";
import { needsTwoStep } from "@/lib/totpCore";
import { recordSignIn } from "@/lib/signIns";
import { appsFor, codeHash, newCode, newDeviceToken, sha256, CODE_MINUTES, CODE_TRIES, type AppName } from "@/lib/appAuthCore";

const findUser = async (email: string) => {
  const e = email.trim().toLowerCase();
  if (!e || e.length > 200) return null;
  return (await prisma.user.findUnique({ where: { email: email.trim() } })) ?? (await prisma.user.findUnique({ where: { email: e } }))
    ?? (await prisma.user.findMany({ where: { email: { contains: e.split("@")[1] ?? e } }, take: 200 })).find(u => u.email.toLowerCase() === e) ?? null;
};

/** Which apps this person may use (see appsFor). */
export async function appsForUser(userId: number): Promise<AppName[]> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, email: true, deactivatedAt: true, homeEntity: { select: { hasSpace: true, archived: true, spaceKind: true } }, crewEntry: { select: { worksFor: true } } },
  });
  if (!u || u.deactivatedAt) return [];
  const home = u.homeEntity && u.homeEntity.hasSpace && !u.homeEntity.archived ? (u.homeEntity.spaceKind ?? "workshop") : null;
  const workshopProfile = u.role === "freelancer" ? !!(await prisma.staffProfile.findFirst({ where: { email: u.email }, select: { id: true } })) : false;
  return appsFor({ role: u.role, homeKind: home, crewWorksFor: u.crewEntry?.worksFor ?? null, workshopProfile });
}

/**
 * Email a sign-in code. Always answers the same way, whether or not the address has a login, so the
 * app can't be used to find out who's in the Hub. Returns whether a code was made (for tests and logs).
 */
export async function sendSignInCode(email: string, app: AppName): Promise<boolean> {
  const user = await findUser(email);
  if (!user || user.deactivatedAt) return false;
  if (!(await appsForUser(user.id)).includes(app)) return false;
  // The store reviewers' sample logins use the fixed code (lib/appReview): nothing is sent
  if (isReviewEmail(user.email)) return true;
  const addr = user.email.toLowerCase();
  // Only the newest code works
  await prisma.appSignInCode.updateMany({ where: { email: addr, usedAt: null }, data: { usedAt: new Date() } });
  const code = newCode();
  await prisma.appSignInCode.create({ data: { email: addr, codeHash: codeHash(addr, code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) } });
  const name = app === "tws" ? "TWS Hub" : "PSG Hub";
  if (mailConfigured()) {
    await sendEmail({
      to: user.email,
      subject: `${code} is your ${name} sign-in code`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:520px"><p>Your ${name} app sign-in code is:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p><p>It works for ${CODE_MINUTES} minutes. If you didn't ask for it, ignore this email: nobody can sign in without the code.</p></div>`,
    }).catch(e => console.error("[app] sign-in code email", e instanceof Error ? e.message : e));
  } else if (process.env.NODE_ENV !== "production") {
    // A Mac with no email set up (trying the app with Expo Go): the code goes in the Hub's own log
    console.log(`[app] sign-in code for ${addr}: ${code} (email isn't set up here, so it wasn't sent)`);
  }
  return true;
}

export type VerifyResult = { ok: true; token: string; deviceId: number; userId: number } | { ok: false; error: string; status: number; twoStep?: boolean };

/** Check a code and, if right, sign this phone in: a new token, shown once. */
export async function verifySignInCode(email: string, code: string, device: { app: AppName; name?: string | null; platform?: string | null }, appCode?: string | null): Promise<VerifyResult> {
  const user = await findUser(email);
  const addr = (user?.email ?? email).trim().toLowerCase();
  const row = await prisma.appSignInCode.findFirst({ where: { email: addr, usedAt: null }, orderBy: { id: "desc" } });
  const wrong: VerifyResult = { ok: false, error: "That code isn't right. Check it, or ask for a new one.", status: 400 };
  if (user && !user.deactivatedAt && isReviewEmail(user.email)) {
    if (!reviewCodeMatches(user.email, code)) return wrong;
    return signPhoneIn(user.id, device);
  }
  if (!user || user.deactivatedAt || !row) return wrong;
  if (row.expiresAt < new Date()) return { ok: false, error: "That code has run out. Ask for a new one.", status: 400 };
  if (row.attempts >= CODE_TRIES) return { ok: false, error: "Too many tries. Ask for a new code.", status: 429 };
  if (row.codeHash !== codeHash(addr, code)) {
    await prisma.appSignInCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    return wrong;
  }
  // Staff (13 Dec 2026, round 5 audit): the authenticator app's code as well as the emailed one. The
  // emailed code stays usable while they type it.
  if (needsTwoStep(user.role)) {
    if (!user.totpOnAt) return { ok: false, error: "Set up two-step sign-in on the Hub website first (it asks when you sign in there), then sign in here.", status: 403 };
    const typed = String(appCode ?? "").trim();
    if (!typed) return { ok: false, error: "Now type the code from your authenticator app.", status: 401, twoStep: true };
    if (!(await checkTwoStep(user, typed))) {
      await prisma.appSignInCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
      await recordSignIn({ userId: user.id, kind: "app", ok: false, why: "wrong two-step code", device: device.name ?? null });
      return { ok: false, error: "That authenticator code isn't right. Type the one showing now.", status: 400, twoStep: true };
    }
  }
  // Used once only (a second request with the same code finds it used)
  const used = await prisma.appSignInCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) return wrong;
  return signPhoneIn(user.id, device);
}

async function signPhoneIn(userId: number, device: { app: AppName; name?: string | null; platform?: string | null }): Promise<VerifyResult> {
  if (!(await appsForUser(userId)).includes(device.app)) return { ok: false, error: "Your login doesn't use this app.", status: 403 };
  const token = newDeviceToken();
  const d = await prisma.appDevice.create({
    data: { userId, tokenHash: sha256(token), app: device.app, name: device.name?.slice(0, 80) || null, platform: device.platform === "ios" || device.platform === "android" ? device.platform : null },
  });
  await recordSignIn({ userId, kind: "app", ok: true, device: d.name ?? (d.platform === "ios" ? "iPhone app" : d.platform === "android" ? "Android app" : `${device.app === "tws" ? "TWS" : "PSG"} Hub app`) });
  return { ok: true, token, deviceId: d.id, userId };
}

export type AppDeviceSession = { deviceId: number; app: AppName; session: Session };

/** The phone and person behind an app token, as the same session shape the website's sign-in gives. */
export async function sessionForAppToken(token: string): Promise<AppDeviceSession | null> {
  const d = await prisma.appDevice.findUnique({
    where: { tokenHash: sha256(token) },
    select: { id: true, app: true, revokedAt: true, lastUsedAt: true, user: { select: { id: true, name: true, email: true, role: true, permissions: true, avatarUrl: true, deactivatedAt: true } } },
  });
  if (!d || d.revokedAt || d.user.deactivatedAt) return null;
  // Not used for 60 days (13 Dec 2026, round 5 audit): ended, so a lost phone doesn't stay signed in for ever
  if (Date.now() - d.lastUsedAt.getTime() > 60 * 86400e3) { await prisma.appDevice.update({ where: { id: d.id }, data: { revokedAt: new Date(), pushToken: null } }).catch(() => {}); return null; }
  // Note when it was last used (at most every 10 minutes, so every request isn't a write)
  if (Date.now() - d.lastUsedAt.getTime() > 10 * 60_000) await prisma.appDevice.update({ where: { id: d.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  const u = d.user;
  const session = {
    user: { id: String(u.id), name: u.name, email: u.email, role: u.role, permissions: u.permissions ?? null, avatarUrl: u.avatarUrl ?? null },
    expires: new Date(Date.now() + 60 * 60_000).toISOString(),
  } as unknown as Session;
  return { deviceId: d.id, app: d.app === "tws" ? "tws" : "psg", session };
}

/** Sign a phone out (its own token) or end one of your phones; admins can end anyone's. */
export async function endDevice(deviceId: number, by: { userId: number; role: string }) {
  const d = await prisma.appDevice.findUnique({ where: { id: deviceId }, select: { userId: true, revokedAt: true } });
  if (!d || (d.userId !== by.userId && by.role !== "admin")) return false;
  if (!d.revokedAt) await prisma.appDevice.update({ where: { id: deviceId }, data: { revokedAt: new Date(), pushToken: null } });
  return true;
}

/** The phone behind this request's app token, if it came from the app. */
export async function appDeviceFromRequest(req: Request): Promise<AppDeviceSession | null> {
  const { appTokenFrom } = await import("@/lib/appAuthCore");
  const token = appTokenFrom(req.headers.get("authorization"));
  return token ? sessionForAppToken(token) : null;
}

const MODULES = ["bd", "productions", "crew", "venues", "tasks", "property", "finance", "sales", "marketing", "roadmap", "suppliers", "storage", "fun", "ask"];

/** What the app needs to know about the signed-in person to build its tabs. */
export async function appMe(userId: number, thisApp: AppName | null) {
  const { parsePerms, canAccess, financeLevel } = await import("@/lib/permissions");
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, name: true, email: true, role: true, permissions: true, avatarUrl: true, homeRole: true, workshopManager: true,
      homeEntity: { select: { id: true, name: true, shortName: true, slug: true, hasSpace: true, archived: true, spaceKind: true } },
      crewEntry: { select: { id: true, name: true, workerType: true, worksFor: true } },
    },
  });
  if (!u) return null;
  const perms = parsePerms(u.permissions);
  const h = u.homeEntity;
  return {
    id: u.id, name: u.name, email: u.email, role: u.role, avatarUrl: u.avatarUrl,
    apps: await appsForUser(u.id), thisApp,
    modules: MODULES.filter(m => canAccess(perms, m, u.role)),
    finance: financeLevel(u.role, u.permissions),
    homeRole: u.homeRole, workshopManager: u.workshopManager,
    homeCompany: h ? { id: h.id, name: h.shortName || h.name, slug: h.hasSpace && !h.archived ? h.slug : null, kind: h.hasSpace && !h.archived ? (h.spaceKind ?? "workshop") : null } : null,
    crew: u.crewEntry ? { id: u.crewEntry.id, workerType: u.crewEntry.workerType, worksFor: u.crewEntry.worksFor } : null,
  };
}
