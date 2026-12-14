// Sign-in activity (14 Dec 2026, roadmap quick win): each sign-in to the website or a phone app, and each
// wrong password or code for a real login. Kept 90 days. Never stops a sign-in: failures are logged and ignored.
import { prisma } from "@/lib/prisma";
import { deviceFrom } from "@/lib/auditCore";

export const SIGN_IN_DAYS = 90;

export async function recordSignIn(e: { userId: number; kind: "web" | "app"; ok: boolean; why?: string | null; ip?: string | null; userAgent?: string | null; device?: string | null }) {
  try {
    await prisma.userSignIn.create({
      data: {
        userId: e.userId, kind: e.kind, ok: e.ok, why: e.why ?? null,
        ip: e.ip && e.ip !== "unknown" ? e.ip.slice(0, 60) : null,
        device: (e.device || deviceFrom(e.userAgent))?.slice(0, 80) ?? null,
      },
    });
    // Older than 90 days: gone (checked on each good sign-in, which is often enough)
    if (e.ok) await prisma.userSignIn.deleteMany({ where: { at: { lt: new Date(Date.now() - SIGN_IN_DAYS * 86400e3) } } });
  } catch (err) {
    console.error("[sign-ins]", err instanceof Error ? err.message : err);
  }
}
