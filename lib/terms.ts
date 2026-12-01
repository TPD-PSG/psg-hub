// Terms and conditions (2 Dec 2026). Admins paste the wording in Admin → Terms; each change is a new
// version. Everyone agrees to the current one: new users when they accept their invite, existing
// users at their next visit (the whole Hub waits until they do), and again whenever it changes.
import { prisma } from "@/lib/prisma";

export const currentTerms = () => prisma.termsVersion.findFirst({ orderBy: { version: "desc" }, select: { version: true, title: true, body: true, publishedAt: true } });

/** The current terms, if this person hasn't agreed to them yet; null when there's nothing to agree to. */
export async function pendingTermsFor(userId: number) {
  const t = await currentTerms();
  if (!t) return null;
  const done = await prisma.termsAcceptance.count({ where: { userId, version: t.version } });
  return done ? null : t;
}

/** Record that someone agreed to a version (only the current one can be agreed to). */
export async function acceptTerms(userId: number, version: number, via: "signup" | "visit" | "published") {
  const t = await currentTerms();
  if (!t || t.version !== version) return { error: "The terms have changed: read the new version and agree to that" };
  await prisma.termsAcceptance.upsert({ where: { userId_version: { userId, version } }, create: { userId, version, via }, update: {} });
  return { ok: true as const };
}
