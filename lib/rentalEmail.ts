// Rentals website stage 5 (11 Dec 2026): the Friday offers email, with the database. The rules and
// the email itself are in lib/rentalEmailCore.ts.
import { emailsOf } from "@/lib/clients";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { availability, hireTotals } from "@/lib/rentals";
import { hiresAround, ownedFor } from "@/lib/rentalAccess";
import { notify } from "@/lib/clientPortal";
import { rentalStaff } from "@/lib/rentalClients";
import { RENTALS_FROM } from "@/lib/rentalWebQuotes";
import { rentalsFeed, webSpace } from "@/lib/rentalsWeb";
import { upcomingVans, vanPct } from "@/lib/rentalVans";
import { addDaysYmd, ukToday } from "@/lib/rentalOffersCore";
import {
  DEFAULT_INTRO, defaultSubject, fridayEmailHtml, fridaySendAt, isDue, isThursday, mergeRecipients, reasonFor, yearAgo,
  type EmailContent, type EmailKit,
} from "@/lib/rentalEmailCore";

const HUB = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
export const unsubscribeLink = (token: string) => `${HUB()}/rentals-unsubscribe/${token}`;
const clickLink = (token: string) => (u: string) => `${HUB()}/api/rentals-email/c/${token}?u=${encodeURIComponent(u)}`;
const pixelLink = (token: string) => `${HUB()}/api/rentals-email/o/${token}`;
const ids = (s: string) => { try { const a = JSON.parse(s); return Array.isArray(a) ? a.filter((n): n is number => Number.isInteger(n)) : []; } catch { return []; } };

export async function emailSettings(entityId: number) {
  const s = await prisma.rentalOfferSettings.findUnique({ where: { entityId }, select: { emailApprovers: true, emailAutoDraft: true } });
  return { approverIds: ids(s?.emailApprovers ?? "[]"), autoDraft: s?.emailAutoDraft ?? true };
}
/** Approvers set for the space, or (none set yet) Hub admins. */
export async function approversOf(entityId: number) {
  const set = (await emailSettings(entityId)).approverIds;
  if (set.length) return set;
  return (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
}

/** Who gets it now: clients who hired in the last 12 months, and website opt-ins, less opt-outs. */
export async function recipientsNow(entityId: number, now = new Date()) {
  const [hired, optIns, out] = await Promise.all([
    prisma.rentalHire.findMany({ where: { entityId, status: { in: ["confirmed", "out", "returned"] }, outDate: { gte: yearAgo(now) } }, select: { clientEmail: true, clientName: true, clientId: true, client: { select: { billingEmail: true, name: true } } } }),
    prisma.rentalHire.findMany({ where: { entityId, offersOptIn: true }, select: { clientEmail: true, clientName: true, clientId: true } }),
    prisma.rentalEmailOptOut.findMany({ select: { email: true } }),
  ]);
  const rows = [
    ...hired.flatMap(h => [{ email: h.clientEmail, name: h.clientName, clientId: h.clientId, hired: true }, ...emailsOf(h.client?.billingEmail).map(email => ({ email, name: null, clientId: h.clientId, hired: true }))]),
    ...optIns.map(h => ({ email: h.clientEmail, name: h.clientName, clientId: null as number | null })),
  ];
  return mergeRecipients(rows, new Set(out.map(o => o.email.toLowerCase())));
}

/** The parts of the email that are the same for everyone (offers live at the moment it's built). */
export async function emailContent(spaceSlug: string): Promise<EmailContent & { feed: Awaited<ReturnType<typeof rentalsFeed>>["items"] }> {
  const feed = (await rentalsFeed(spaceSlug, HUB())).items;
  const today = ukToday();
  const toKit = (i: (typeof feed)[number]): EmailKit => ({ slug: i.slug, name: i.name, photo: i.photo, dayRate: i.dayRate, offerPct: i.offer?.pct ?? null, offerTo: i.offer?.to ?? null });
  const on = feed.filter(i => i.offer && i.offer.to >= today).sort((a, b) => b.offer!.pct - a.offer!.pct);
  const space = await webSpace(spaceSlug);
  const vans = (await upcomingVans()).filter(v => v.day <= addDaysYmd(today, 27));
  return {
    feed,
    offers: on.map(toKit),
    offerFrom: on.length ? on.map(i => i.offer!.from).sort()[0] : null,
    offerTo: on.length ? on.map(i => i.offer!.to).sort().reverse()[0] : null,
    maxPct: on.length ? on[0].offer!.pct : null,
    popular: feed.filter(i => i.popular && !i.offer).slice(0, 4).map(toKit),
    newKit: feed.filter(i => i.isNew && !i.offer && !i.popular).slice(0, 4).map(toKit),
    vans: vans.map(v => ({ day: v.day, town: v.town, postcode: v.postcode })),
    vanPct: space ? await vanPct(space.id) : 30,
  };
}

/** Kit someone hired in the last year that's on the website and free over the next 4 weeks (up to 4). */
async function hiredBeforeFor(entityId: number, to: string, clientId: number | null, freeSet: Set<number>, slugOf: Map<number, string>, kitOf: Map<string, EmailKit>) {
  const lines = await prisma.rentalHireLine.findMany({
    where: { hire: { entityId, status: { in: ["confirmed", "out", "returned"] }, outDate: { gte: yearAgo() }, OR: [{ clientEmail: to }, ...(clientId ? [{ clientId }] : [])] } },
    select: { productId: true, quantity: true },
  });
  const tally = new Map<number, number>();
  for (const l of lines) tally.set(l.productId, (tally.get(l.productId) ?? 0) + l.quantity);
  return [...tally].sort((a, b) => b[1] - a[1]).map(([pid]) => pid).filter(pid => freeSet.has(pid) && slugOf.has(pid))
    .map(pid => kitOf.get(slugOf.get(pid)!)!).filter(Boolean).slice(0, 4);
}

/** Ticked kit with at least one free on every day of the next 4 weeks. */
async function freeNext4Weeks(entityId: number) {
  const from = new Date(`${ukToday()}T00:00:00Z`), to = new Date(`${addDaysYmd(ukToday(), 27)}T00:00:00Z`);
  const [rows, owned, hires] = await Promise.all([
    prisma.rentalProduct.findMany({ where: { entityId, archived: false, onWebsite: true, webSlug: { not: null } }, select: { id: true, webSlug: true } }),
    ownedFor(entityId), hiresAround(entityId, from, to),
  ]);
  const av = availability(owned, hires, from, to);
  const free = new Set<number>();
  for (const r of rows) { const a = av.get(r.id); if ((a ? Math.min(...a.byDay.map(d => d.free)) : owned.get(r.id) ?? 0) > 0) free.add(r.id); }
  return { free, slugOf: new Map(rows.map(r => [r.id, r.webSlug!])) };
}

/** One person's email (their name, kit they hired before, their own links). */
export async function renderFor(e: { entityId: number; subject: string; intro: string }, spaceSlug: string, r: { to: string; name: string | null; clientId: number | null; hired: boolean; token: string | null }, pre?: { c: Awaited<ReturnType<typeof emailContent>>; free: Awaited<ReturnType<typeof freeNext4Weeks>> }) {
  const c = pre?.c ?? (await emailContent(spaceSlug));
  const free = pre?.free ?? (await freeNext4Weeks(e.entityId));
  const kitOf = new Map(c.feed.map(i => [i.slug, { slug: i.slug, name: i.name, photo: i.photo, dayRate: i.dayRate, offerPct: i.offer?.pct ?? null, offerTo: i.offer?.to ?? null } as EmailKit]));
  const hiredBefore = await hiredBeforeFor(e.entityId, r.to, r.clientId, free.free, free.slugOf, kitOf);
  const token = r.token ?? "preview";
  return fridayEmailHtml({
    subject: e.subject, intro: e.intro, name: r.name, c, hiredBefore,
    link: r.token ? clickLink(token) : (u: string) => u, unsubscribeUrl: unsubscribeLink(token), pixelUrl: r.token ? pixelLink(token) : null, reason: reasonFor(r.hired),
  });
}

/** Send one email from rentals@ (else the Hub's address, replies to rentals@). Never without mail set up. */
async function deliver(to: string, subject: string, html: string) {
  if (!mailConfigured()) throw new Error("Email isn't set up on this server");
  const msg = { to, subject, html, fromName: "PSG Rentals", replyTo: RENTALS_FROM() };
  try { await sendEmail({ ...msg, from: RENTALS_FROM() }); }
  catch { await sendEmail(msg); }
}

/** A new draft for the coming Friday (or the given time). */
export async function draftEmail(entityId: number, spaceSlug: string, sendAt = fridaySendAt()) {
  const c = await emailContent(spaceSlug);
  return prisma.rentalEmail.create({ data: { entityId, sendAt, subject: defaultSubject(c.maxPct), intro: DEFAULT_INTRO } });
}

/** Thursday, from the daily job (after the offers are drafted): each rentals space with ticked kit gets a draft email, and its approvers are told. */
export async function thursdayEmails(now = new Date()) {
  if (!isThursday(now)) return { made: 0 };
  const sendAt = fridaySendAt(now);
  const spaces = await prisma.entity.findMany({ where: { hasSpace: true, spaceKind: "rentals", rentalProducts: { some: { onWebsite: true, archived: false } } }, select: { id: true, slug: true } });
  let made = 0;
  for (const sp of spaces) {
    if (!sp.slug || !(await emailSettings(sp.id)).autoDraft) continue;
    if (await prisma.rentalEmail.findFirst({ where: { entityId: sp.id, sendAt }, select: { id: true } })) continue;
    const e = await draftEmail(sp.id, sp.slug, sendAt);
    made++;
    const who = [...new Set([...(await approversOf(sp.id)), ...(await rentalStaff(sp.id))])];
    await notify(who, { kind: "rental_request", title: "The Friday offers email is ready to check", body: "Check the offers, send yourself a test and approve it to go out on Friday at 11:30.", link: `/spaces/${sp.slug}/friday-email?email=${e.id}` }).catch(() => null);
  }
  return { made };
}

/** Send what's due, up to `limit` emails this run (the live server runs it every minute). */
export async function runRentalEmails(limit = 30, now = new Date()) {
  const out = { sent: 0, failed: 0 };
  const due = (await prisma.rentalEmail.findMany({ where: { status: { in: ["approved", "sending"] } }, orderBy: { sendAt: "asc" }, include: { entity: { select: { slug: true } } } })).filter(e => isDue(e, now));
  for (const e of due) {
    if (!e.entity.slug) continue;
    if (e.status === "approved") {
      const claimed = await prisma.rentalEmail.updateMany({ where: { id: e.id, status: "approved" }, data: { status: "sending", startedAt: now } });
      if (!claimed.count) continue;
      const list = await recipientsNow(e.entityId, now);
      await prisma.rentalEmailSend.createMany({ data: list.map(r => ({ emailId: e.id, to: r.to, name: r.name, clientId: r.clientId, hired: r.hired, token: randomBytes(18).toString("base64url") })) });
      await prisma.rentalEmail.update({ where: { id: e.id }, data: { recipients: list.length } });
    }
    const batch = await prisma.rentalEmailSend.findMany({ where: { emailId: e.id, sentAt: null, error: null }, take: Math.max(0, limit - out.sent - out.failed) });
    const pre = batch.length ? { c: await emailContent(e.entity.slug), free: await freeNext4Weeks(e.entityId) } : undefined;
    const optedOut = new Set((await prisma.rentalEmailOptOut.findMany({ where: { email: { in: batch.map(b => b.to) } }, select: { email: true } })).map(o => o.email));
    for (const s of batch) {
      if (optedOut.has(s.to)) { await prisma.rentalEmailSend.update({ where: { id: s.id }, data: { error: "Unsubscribed" } }); continue; }
      try {
        await deliver(s.to, e.subject, await renderFor(e, e.entity.slug, s, pre));
        await prisma.rentalEmailSend.update({ where: { id: s.id }, data: { sentAt: new Date() } });
        out.sent++;
      } catch (err) {
        const msg = (err instanceof Error ? err.message : String(err)).slice(0, 300);
        await prisma.rentalEmailSend.update({ where: { id: s.id }, data: { error: msg } });
        await prisma.rentalEmail.update({ where: { id: e.id }, data: { lastError: msg } });
        out.failed++;
      }
    }
    const left = await prisma.rentalEmailSend.count({ where: { emailId: e.id, sentAt: null, error: null } });
    if (!left) await prisma.rentalEmail.update({ where: { id: e.id }, data: { status: "sent", sentAt: new Date() } });
    if (out.sent + out.failed >= limit) break;
  }
  return out;
}

/** A test to one address, marked as a test (links go straight to the site; nothing is counted). */
export async function sendTest(emailId: number, to: string) {
  const e = await prisma.rentalEmail.findUnique({ where: { id: emailId }, include: { entity: { select: { slug: true } } } });
  if (!e?.entity.slug) throw new Error("That email has gone");
  await deliver(to, `[Test] ${e.subject}`, await renderFor(e, e.entity.slug, { to, name: null, clientId: null, hired: false, token: null }));
}

/** How it went: sent, opens, clicks, and quotes from it with their value. */
export async function emailResults(emailId: number) {
  const [sent, failed, opened, clicked, hires] = await Promise.all([
    prisma.rentalEmailSend.count({ where: { emailId, sentAt: { not: null } } }),
    prisma.rentalEmailSend.count({ where: { emailId, error: { not: null } } }),
    prisma.rentalEmailSend.count({ where: { emailId, openedAt: { not: null } } }),
    prisma.rentalEmailSend.count({ where: { emailId, clickedAt: { not: null } } }),
    prisma.rentalHire.findMany({ where: { offerEmailId: emailId, status: { not: "cancelled" } }, select: { id: true, number: true, title: true, status: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true, rateBasis: true, discountPct: true, dealPrice: true, vatRate: true,
      lines: { select: { quantity: true, dayRate: true, weekRate: true, unitPrice: true, discountPct: true, rateBasis: true, sectionId: true } }, charges: { select: { quantity: true, unitPrice: true, sectionId: true } }, sections: { select: { id: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true } } } }),
  ]);
  const quotes = hires.map(h => ({ id: h.id, number: h.number, title: h.title, status: h.status, net: Math.round(hireTotals(h).net * 100) / 100 }));
  const booked = quotes.filter(q => ["confirmed", "out", "returned"].includes(q.status));
  return { sent, failed, opened, clicked, quotes, quoteValue: quotes.reduce((a, q) => a + q.net, 0), booked: booked.length, bookedValue: booked.reduce((a, q) => a + q.net, 0) };
}

/** The send token from a website basket: the email it came from (to count the quote). */
export async function emailForToken(token: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  return (await prisma.rentalEmailSend.findUnique({ where: { token }, select: { emailId: true } }))?.emailId ?? null;
}

