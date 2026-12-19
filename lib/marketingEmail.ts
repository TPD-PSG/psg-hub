// Marketing stage 3a (6 Dec 2026): newsletter contacts and sending. Sends through the Hub's Microsoft
// 365 mail (lib/mail sendEmail) from MARKETING_NEWSLETTER_FROM (else the Hub's usual sender), 30 at a
// time on the live server's five-minute tick, so a list of a few hundred goes out within the hour.
// Another provider can replace `deliver` below without touching the rest.
// PSG mailing list stage 1 (19 Dec 2026): app brands' newsletters come from MARKETING_APPS_NEWSLETTER_FROM
// (news@production-solutions.app), and every email links to a page where people choose what they get.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mail";
import { appContactPlan, APP_SOURCES, type AppContact, type AppContactResult, brandIdsOf, canReceive, chosenBrandIds, cleanEmail, confirmEmail, erasedMark, newsletterEmail, preferenceSections, reasonLine } from "@/lib/marketingEmailCore";

const origin = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
export const newToken = () => crypto.randomBytes(24).toString("base64url");
export const fingerprint = (email: string) => crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** Erase someone (right to be forgotten): their details go; a fingerprint stays so they're never re-added. */
export async function erase(id: number) {
  const c = await prisma.marketingContact.findUnique({ where: { id } });
  if (!c) return false;
  const mark = erasedMark(fingerprint(c.email));
  await prisma.marketingContact.deleteMany({ where: { email: mark } });
  await prisma.marketingContact.update({ where: { id }, data: { email: mark, name: null, organisation: null, consentNote: "Erased on request", unsubscribedAt: c.unsubscribedAt ?? new Date(), clientContactId: null, brandIds: "[]" } });
  return true;
}
export const unsubscribeUrl = (token: string) => `${origin()}/api/marketing/newsletter/unsubscribe?t=${encodeURIComponent(token)}`;
export const preferencesUrl = (token: string) => `${origin()}/api/marketing/newsletter/preferences?t=${encodeURIComponent(token)}`;
export const confirmUrl = (token: string) => `${origin()}/api/marketing/newsletter/confirm?t=${encodeURIComponent(token)}`;

/** The one place an email leaves: swap this for another provider later. */
async function deliver(to: string, subject: string, html: string, from?: string) {
  await sendEmail({ to, subject, html, from: from || process.env.MARKETING_NEWSLETTER_FROM || undefined });
}
/** Who a brand's newsletter comes from: app brands from the apps address when it's set. */
export const senderFor = (brand: { isApp: boolean }) => (brand.isApp && process.env.MARKETING_APPS_NEWSLETTER_FROM) || undefined;

const addBrand = (s: string, brandId: number) => JSON.stringify([...new Set([...brandIdsOf(s), brandId])]);

/** A website sign-up: saved as waiting, and a confirm email sent (double opt-in). Someone already
 *  confirmed just gets the brand added; someone who unsubscribed must confirm again. */
export async function signUp(emailRaw: unknown, name: string | null, brand: { id: number; name: string }): Promise<{ ok: boolean; error?: string }> {
  const email = cleanEmail(emailRaw);
  if (!email) return { ok: false, error: "That email address doesn't look right" };
  const had = await prisma.marketingContact.findUnique({ where: { email } });
  if (had && had.confirmedAt && !had.unsubscribedAt) {
    await prisma.marketingContact.update({ where: { id: had.id }, data: { brandIds: addBrand(had.brandIds, brand.id) } });
    return { ok: true };
  }
  const token = newToken();
  const data = { name: name ?? had?.name ?? null, consentSource: "website", consentNote: `Signed up on the ${brand.name} website`, consentAt: new Date(), confirmedAt: null, unsubscribedAt: had?.unsubscribedAt ?? null, token };
  const c = had
    ? await prisma.marketingContact.update({ where: { id: had.id }, data: { ...data, brandIds: addBrand(had.brandIds, brand.id) } })
    : await prisma.marketingContact.create({ data: { ...data, email, brandIds: JSON.stringify([brand.id]) } });
  const m = confirmEmail(brand.name, confirmUrl(c.token));
  await deliver(email, m.subject, m.html).catch(e => console.error("[newsletter confirm]", e instanceof Error ? e.message : e));
  return { ok: true };
}

/** The confirm link: consent starts now (and a past unsubscribe is lifted, as they've asked again). */
export async function confirm(token: string) {
  const c = await prisma.marketingContact.findUnique({ where: { token } });
  if (!c) return null;
  if (!c.confirmedAt || c.unsubscribedAt) await prisma.marketingContact.update({ where: { id: c.id }, data: { confirmedAt: new Date(), unsubscribedAt: null, consentAt: new Date() } });
  return c;
}

/** The unsubscribe link: at once, for every brand. */
export async function unsubscribe(token: string) {
  const c = await prisma.marketingContact.findUnique({ where: { token } });
  if (!c) return null;
  if (!c.unsubscribedAt) await prisma.marketingContact.update({ where: { id: c.id }, data: { unsubscribedAt: new Date() } });
  return c;
}

/** Existing client contacts onto a brand's list (soft opt-in). Never re-adds anyone who unsubscribed. */
export async function importClients(brandId: number, clientIds: number[] | "all", userId: number) {
  const contacts = await prisma.contact.findMany({
    where: { email: { not: null }, ...(clientIds === "all" ? {} : { clientId: { in: clientIds } }) },
    select: { id: true, name: true, email: true, client: { select: { name: true } } },
  });
  const out = { added: 0, already: 0, unsubscribed: 0, bad: 0 };
  for (const k of contacts) {
    const email = cleanEmail(k.email);
    if (!email) { out.bad++; continue; }
    if (await prisma.marketingContact.findUnique({ where: { email: erasedMark(fingerprint(email)) }, select: { id: true } })) { out.unsubscribed++; continue; }
    const had = await prisma.marketingContact.findUnique({ where: { email } });
    if (had?.unsubscribedAt) { out.unsubscribed++; continue; }
    if (had) {
      if (brandIdsOf(had.brandIds).includes(brandId)) { out.already++; continue; }
      await prisma.marketingContact.update({ where: { id: had.id }, data: { brandIds: addBrand(had.brandIds, brandId), clientContactId: had.clientContactId ?? k.id } });
      out.added++;
      continue;
    }
    await prisma.marketingContact.create({ data: {
      email, name: k.name, organisation: k.client.name, brandIds: JSON.stringify([brandId]), consentSource: "soft_opt_in",
      consentNote: `Existing client: ${k.client.name}`, confirmedAt: new Date(), token: newToken(), clientContactId: k.id, addedById: userId,
    } });
    out.added++;
  }
  return out;
}

/** Who a newsletter would go to now. */
export async function recipientsFor(brandId: number) {
  const all = await prisma.marketingContact.findMany({ where: { unsubscribedAt: null, confirmedAt: { not: null } }, select: { id: true, email: true, consentSource: true, confirmedAt: true, unsubscribedAt: true, brandIds: true, token: true } });
  return all.filter(c => canReceive(c, brandId));
}

/** Send approved newsletters, up to `limit` emails this run. Consent is checked again for each email. */
export async function runNewsletters(limit = 30): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  const due = await prisma.marketingNewsletter.findMany({ where: { status: { in: ["approved", "sending"] } }, orderBy: { approvedAt: "asc" }, include: { brand: { select: { name: true, color: true, isApp: true } } } });
  for (const n of due) {
    if (n.status === "approved") {
      // Take the list as it stands now
      const list = await recipientsFor(n.brandId);
      await prisma.marketingNewsletterSend.createMany({ data: list.map(c => ({ newsletterId: n.id, contactId: c.id })) });
      await prisma.marketingNewsletter.update({ where: { id: n.id }, data: { status: "sending", recipients: list.length } });
    }
    const batch = await prisma.marketingNewsletterSend.findMany({ where: { newsletterId: n.id, sentAt: null, error: null }, take: Math.max(0, limit - out.sent - out.failed), include: { contact: true } });
    for (const s of batch) {
      const c = s.contact;
      if (!canReceive(c, n.brandId)) { await prisma.marketingNewsletterSend.update({ where: { id: s.id }, data: { error: "No longer on the list" } }); continue; }
      try {
        await deliver(c.email, n.subject, newsletterEmail({ brand: n.brand.name, color: n.brand.color, subject: n.subject, body: n.body, unsubscribeUrl: unsubscribeUrl(c.token), preferencesUrl: preferencesUrl(c.token), reason: reasonLine(c.consentSource, n.brand.name) }), senderFor(n.brand));
        await prisma.marketingNewsletterSend.update({ where: { id: s.id }, data: { sentAt: new Date() } });
        out.sent++;
      } catch (e) {
        await prisma.marketingNewsletterSend.update({ where: { id: s.id }, data: { error: (e instanceof Error ? e.message : String(e)).slice(0, 300) } });
        out.failed++;
      }
    }
    const [sent, failed, left] = await Promise.all([
      prisma.marketingNewsletterSend.count({ where: { newsletterId: n.id, sentAt: { not: null } } }),
      prisma.marketingNewsletterSend.count({ where: { newsletterId: n.id, error: { not: null } } }),
      prisma.marketingNewsletterSend.count({ where: { newsletterId: n.id, sentAt: null, error: null } }),
    ]);
    await prisma.marketingNewsletter.update({ where: { id: n.id }, data: { sentCount: sent, failedCount: failed, ...(left ? {} : { status: "sent", sentAt: new Date() }) } });
    if (out.sent + out.failed >= limit) break;
  }
  return out;
}

/** "Send me a test": the newsletter to the person pressing it, marked as a test. */
export async function sendTest(newsletterId: number, to: string) {
  const n = await prisma.marketingNewsletter.findUnique({ where: { id: newsletterId }, include: { brand: { select: { name: true, color: true, isApp: true } } } });
  if (!n) throw new Error("That newsletter has gone");
  await deliver(to, `[Test] ${n.subject}`, newsletterEmail({ brand: n.brand.name, color: n.brand.color, subject: n.subject, body: n.body, unsubscribeUrl: unsubscribeUrl("test"), preferencesUrl: preferencesUrl("test"), reason: "This is a test: only you got it." }), senderFor(n.brand));
}

export const NEWSLETTER_SELECT = { id: true, brandId: true, subject: true, body: true, status: true, approvedAt: true, sentAt: true, recipients: true, sentCount: true, failedCount: true, lastError: true, createdAt: true, updatedAt: true, brand: { select: { id: true, name: true, color: true } } } as const;

// ── PSG mailing list stage 1 (19 Dec 2026): the preferences page ─────────────────────────────────
/** The brands the preferences page offers: active ones, PSG news first then Apps. */
export async function preferenceBrands() {
  const brands = await prisma.marketingBrand.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, isApp: true } });
  return preferenceSections(brands);
}

/** The contact behind a preferences link (never an erased one). */
export async function contactForPreferences(token: string) {
  if (!token || token === "test") return null;
  const c = await prisma.marketingContact.findUnique({ where: { token } });
  return c && !c.email.startsWith("erased:") ? c : null;
}

/** Save someone's own choices. Nothing ticked = unsubscribed from everything. Ticking after an
 *  unsubscribe, or before confirming, is their own fresh agreement: the link came to their inbox. */
export async function savePreferences(token: string, sent: unknown[], off: boolean) {
  const c = await contactForPreferences(token);
  if (!c) return null;
  const { psg, apps } = await preferenceBrands();
  const shown = [...psg, ...apps].map(b => b.id);
  const ids = off ? brandIdsOf(c.brandIds).filter(id => !shown.includes(id)) : chosenBrandIds(sent, shown, brandIdsOf(c.brandIds));
  const anyShown = ids.some(id => shown.includes(id));
  const now = new Date();
  const fresh = anyShown && (c.unsubscribedAt || !c.confirmedAt);
  return prisma.marketingContact.update({ where: { id: c.id }, data: {
    brandIds: JSON.stringify(ids), prefsAt: now,
    ...(anyShown ? { unsubscribedAt: null } : { unsubscribedAt: c.unsubscribedAt ?? now }),
    ...(fresh ? { confirmedAt: now, consentAt: now, consentSource: "preferences", consentNote: "Chose on their email preferences page" } : {}),
  } });
}

// ── PSG mailing list stage 2 (19 Dec 2026): contacts sent in by the apps ─────────────────────────────
/** One contact from an app onto the PSG list with that app ticked (the rules are appContactPlan's). */
export async function addFromApp(brand: { id: number; name: string }, c: AppContact): Promise<AppContactResult> {
  const erased = !!(await prisma.marketingContact.findUnique({ where: { email: erasedMark(fingerprint(c.email)) }, select: { id: true } }));
  const had = await prisma.marketingContact.findUnique({ where: { email: c.email } });
  const plan = appContactPlan(c, had, erased, brand.id);
  const what = APP_SOURCES.find(s => s.key === c.source)?.label ?? c.source;
  const note = `${brand.name}: ${what}${c.existing ? " (already using it before 19 Dec 2026, work address)" : ""}`;
  switch (plan.result) {
    case "opted_out": case "unsubscribed": case "erased": case "already": case "personal": return plan.result;
    case "confirm": { const r = await signUp(c.email, c.name, brand); return r.ok ? (had?.confirmedAt && !had.unsubscribedAt ? "app_added" : "confirm_sent") : "invalid"; }
    case "create":
      await prisma.marketingContact.create({ data: { email: c.email, name: c.name, organisation: c.organisation, brandIds: JSON.stringify([brand.id]), consentSource: "app", consentNote: note, confirmedAt: new Date(), token: newToken() } });
      return "added";
    case "add":
      await prisma.marketingContact.update({ where: { id: had!.id }, data: {
        brandIds: addBrand(had!.brandIds, brand.id), name: had!.name ?? c.name, organisation: had!.organisation ?? c.organisation,
        ...(plan.confirmNow ? { confirmedAt: new Date(), consentAt: new Date(), consentSource: "app", consentNote: note } : {}),
      } });
      return "app_added";
  }
}

/** How many are on the list for an app brand, and how many joined it in the last 30 days (by consent date). */
export async function appListCounts(brandId: number) {
  const all = await prisma.marketingContact.findMany({ where: { unsubscribedAt: null, confirmedAt: { not: null } }, select: { consentSource: true, confirmedAt: true, unsubscribedAt: true, brandIds: true, consentAt: true } });
  const on = all.filter(c => canReceive(c, brandId));
  const since = Date.now() - 30 * 864e5;
  return { onList: on.length, joined30: on.filter(c => c.consentAt.getTime() >= since).length };
}
