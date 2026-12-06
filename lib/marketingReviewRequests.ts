// Marketing stage 3c (6 Dec 2026): review requests in the database. The daily job (and "Look now")
// finds jobs completed, hires returned and productions closed in the last fortnight, and drafts one
// request each to the client contact, for the brand whose company did the work. The brand's
// approvers are told; a request goes only when an approver presses Send. The link is the brand's own
// review link (typed on the tab) or, failing that, its Google location's (stage 3b).
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mail";
import { deliver } from "@/lib/notifyPrefs";
import { LOOK_BACK_DAYS, blocked, defaultText, pickContact, requestEmail, validReviewUrl, type RequestSource } from "@/lib/marketingReviewRequestCore";

type BrandRow = { id: number; name: string; entityId: number | null; reviewLink: string | null; gbpReviewUrl: string | null; accountsFrom: { reviewLink: string | null; gbpReviewUrl: string | null } | null };

/** The review page a brand's requests link to (its own, else its account brand's). */
export function reviewLinkFor(b: Pick<BrandRow, "reviewLink" | "gbpReviewUrl" | "accountsFrom">): string | null {
  const u = b.reviewLink ?? b.gbpReviewUrl ?? b.accountsFrom?.reviewLink ?? b.accountsFrom?.gbpReviewUrl ?? null;
  return validReviewUrl(u) ? u : null;
}

const BRAND_SELECT = { id: true, name: true, entityId: true, reviewLink: true, gbpReviewUrl: true, accountsFrom: { select: { reviewLink: true, gbpReviewUrl: true } } } as const;

/** Is this person blocked from a request: unsubscribed, erased, or asked in the last 90 days? */
async function whyNot(email: string, now: Date): Promise<string | null> {
  const [mc, last] = await Promise.all([
    prisma.marketingContact.findUnique({ where: { email }, select: { unsubscribedAt: true } }),
    prisma.marketingReviewRequest.findFirst({ where: { email, status: "sent" }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
  ]);
  return blocked({ unsubscribed: !!mc?.unsubscribedAt, lastAskedAt: last?.sentAt ?? null, now });
}

type Found = { source: RequestSource; sourceId: number; title: string; what: string; entityId: number | null; contact: { name: string | null; email: string } | null };

export type FindResult = { drafted: number; skipped: number };

/** Draft requests for records closed lately that haven't had one. */
export async function findRequests(now = new Date()): Promise<FindResult> {
  const out: FindResult = { drafted: 0, skipped: 0 };
  const since = new Date(now.getTime() - LOOK_BACK_DAYS * 86400e3);
  const brands: BrandRow[] = await prisma.marketingBrand.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: BRAND_SELECT });
  if (!brands.length) return out;
  const brandFor = (entityId: number | null) => brands.find(b => entityId != null && b.entityId === entityId) ?? brands[0];
  const clientPeople = { contacts: { select: { name: true, email: true, role: true }, orderBy: { id: "asc" as const } } };

  const found: Found[] = [];
  const jobs = await prisma.job.findMany({ where: { status: "complete", updatedAt: { gte: since, lte: now } }, select: { id: true, number: true, title: true, entityId: true, contacts: { select: { name: true, email: true, role: true } }, client: { select: clientPeople } } });
  for (const j of jobs) found.push({ source: "job", sourceId: j.id, title: `${j.number} ${j.title}`, what: j.title, entityId: j.entityId, contact: pickContact({ recordContacts: j.contacts, clientContacts: j.client?.contacts }) });
  const hires = await prisma.rentalHire.findMany({ where: { status: "returned", updatedAt: { gte: since, lte: now } }, select: { id: true, number: true, title: true, entityId: true, clientName: true, clientEmail: true, client: { select: clientPeople } } });
  for (const h of hires) found.push({ source: "hire", sourceId: h.id, title: `${h.number} ${h.title}`, what: `the hire for ${h.title}`, entityId: h.entityId, contact: pickContact({ clientContacts: h.client?.contacts, fallback: { name: h.clientName, email: h.clientEmail } }) });
  const shows = await prisma.production.findMany({ where: { status: "closed", archived: false, updatedAt: { gte: since, lte: now }, bdClientId: { not: null } }, select: { id: true, name: true, entityId: true, bdClient: { select: clientPeople } } });
  for (const p of shows) found.push({ source: "production", sourceId: p.id, title: p.name, what: p.name, entityId: p.entityId, contact: pickContact({ clientContacts: p.bdClient?.contacts }) });
  if (!found.length) return out;

  const had = await prisma.marketingReviewRequest.findMany({ where: { OR: found.map(f => ({ source: f.source, sourceId: f.sourceId })) }, select: { source: true, sourceId: true } });
  const done = new Set(had.map(h => `${h.source}:${h.sourceId}`));
  const perBrand = new Map<number, number>();
  for (const f of found) {
    if (done.has(`${f.source}:${f.sourceId}`)) continue;
    const brand = brandFor(f.entityId);
    const text = defaultText({ name: f.contact?.name ?? null, brand: brand.name, what: f.what });
    const reason = !f.contact ? "No client contact with an email address" : await whyNot(f.contact.email, now);
    await prisma.marketingReviewRequest.create({ data: {
      brandId: brand.id, source: f.source, sourceId: f.sourceId, title: f.title.slice(0, 200), contactName: f.contact?.name ?? null, email: f.contact?.email ?? null,
      ...text, status: reason ? "skipped" : "draft", reason,
    } }).catch(() => null); // made by another run at the same moment
    if (reason) out.skipped++;
    else { out.drafted++; perBrand.set(brand.id, (perBrand.get(brand.id) ?? 0) + 1); }
  }
  for (const [brandId, n] of perBrand) {
    const name = brands.find(b => b.id === brandId)?.name ?? "a brand";
    const named = await prisma.marketingBrandApprover.findMany({ where: { brandId }, select: { userId: true } });
    const users = named.length ? named.map(a => a.userId) : (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
    await deliver(users.map(userId => ({ userId, kind: "marketing_review_request" as const, link: "/marketing?tab=email", title: `${n} review request${n === 1 ? "" : "s"} to check for ${name}`, body: "Work just finished: check each request and press Send. Nothing goes until you do." }))).catch(e => console.error("[review requests alert]", e instanceof Error ? e.message : e));
  }
  return out;
}

/** The approver pressed Send. Checked again first: still allowed, and the brand has a review link. */
export async function sendRequest(id: number, userId: number, now = new Date()): Promise<{ ok: boolean; error?: string }> {
  const r = await prisma.marketingReviewRequest.findUnique({ where: { id }, include: { brand: { select: { ...BRAND_SELECT, color: true } } } });
  if (!r || !["draft", "failed"].includes(r.status)) return { ok: false, error: "Only a request waiting to go can be sent" };
  if (!r.email) return { ok: false, error: "There's no email address to send it to" };
  const link = reviewLinkFor(r.brand);
  if (!link) return { ok: false, error: `${r.brand.name} has no Google review link yet: add it on this tab` };
  const why = await whyNot(r.email, now);
  if (why) { await prisma.marketingReviewRequest.update({ where: { id }, data: { status: "skipped", reason: why } }); return { ok: false, error: why }; }
  try {
    await sendEmail({ to: r.email, subject: r.subject, html: requestEmail({ brand: r.brand.name, color: r.brand.color, body: r.body, reviewUrl: link }), from: process.env.MARKETING_NEWSLETTER_FROM || undefined });
    await prisma.$transaction([
      prisma.marketingReviewRequest.update({ where: { id }, data: { status: "sent", sentAt: now, sentById: userId, lastError: null } }),
      prisma.marketingAudit.create({ data: { action: "posted", userId, brandName: r.brand.name, channel: "email", title: `Review request: ${r.title}`.slice(0, 200), detail: r.email } }),
    ]);
    return { ok: true };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await prisma.marketingReviewRequest.update({ where: { id }, data: { status: "failed", lastError: msg } });
    return { ok: false, error: `Couldn't send it: ${msg}` };
  }
}
