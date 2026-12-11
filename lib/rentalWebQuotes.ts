// Rentals website stage 3 (build plan 11 Dec 2026): the office sends a website request its final price
// by email, with a link the client opens with no login; the client accepts there in one click. Accepting
// confirms the hire if nothing is short for its dates (Toby, 11 Dec 2026); if something is, it stays a
// quote marked accepted and the rentals team is told to sort it.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { saveVersion } from "@/lib/rentalQuoteVersions";
import { datedFor, sectionsFor, shortFor } from "@/lib/rentalHires";
import { crewLinesToJobs } from "@/lib/crewOffers";
import { bookingFromHire } from "@/lib/crewPlans";
import { hireByToken, rentalStaff, tellRentalStaff } from "@/lib/rentalClients";
import { hireTotals } from "@/lib/rentals";

const ORIGIN = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
/** Final prices go from the rentals mailbox (Toby, 11 Dec 2026). */
export const RENTALS_FROM = () => process.env.RENTALS_FROM_EMAIL || "rentals@production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDay = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const validToken = (t: string) => /^[A-Za-z0-9_-]{20,64}$/.test(t);
export const quoteLink = (token: string) => `${ORIGIN()}/hire-quote/${token}`;

/**
 * Send the quote's final price: kept as a sent quote version, given a link, and emailed to the client
 * (when the Hub can send email). Returns where it went, or an error to show.
 */
export async function sendFinalPrice(hireId: number, userId: number, to?: string | null) {
  const h = await prisma.rentalHire.findUnique({ where: { id: hireId }, select: { id: true, number: true, title: true, status: true, clientName: true, clientEmail: true, quoteToken: true, outDate: true, returnDate: true, _count: { select: { lines: true, charges: true } } } });
  if (!h) return { error: "Not found", status: 404 as const };
  if (h.status !== "quote") return { error: "Only a quote can be sent a final price", status: 409 as const };
  const email = (to ?? h.clientEmail ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Give the client's email address first", status: 400 as const };
  if (!h._count.lines && !h._count.charges) return { error: "Add the kit or charges to price first", status: 400 as const };
  const v = await saveVersion(h.id, userId, { sent: true, note: "Final price sent by email" });
  if (!v) return { error: "Couldn't keep the quote just now: try again", status: 503 as const };
  const token = h.quoteToken ?? randomBytes(24).toString("base64url");
  await prisma.rentalHire.update({ where: { id: h.id }, data: { quoteToken: token, ...(h.clientEmail ? {} : { clientEmail: email }) } });
  const link = quoteLink(token);
  let emailed: string | null = null;
  if (mailConfigured()) {
    const view = await hireByToken(token);
    const total = view?.totals ? `${gbp(view.totals.net)} + VAT (${gbp(view.totals.gross)} in all)` : null;
    const first = (h.clientName ?? "").split(/\s+/)[0];
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
      <p>Hello${first ? ` ${esc(first)}` : ""},</p>
      <p>Here is the final price for your hire ${esc(h.number)}${h.title ? `, ${esc(h.title)}` : ""}: ${esc(longDay(h.outDate))} to ${esc(longDay(h.returnDate))}${total ? `, <b>${esc(total)}</b>` : ""}.</p>
      <p>The link shows every line and our hire terms. Accept it there in one click and the kit is booked for you.</p>
      <p><a href="${link}" style="display:inline-block;background:#000c3b;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">See the price and accept</a></p>
      <p>Any questions, just reply to this email.</p>
      <p style="color:#5f626a;font-size:12px">Production Solutions Group · Rentals</p></div>`;
    const msg = { to: email, subject: `Your hire price: ${h.number}${h.title ? ` · ${h.title}` : ""}`, html, fromName: "PSG Rentals", replyTo: RENTALS_FROM() };
    try { await sendEmail({ ...msg, from: RENTALS_FROM() }); emailed = email; } catch (e) {
      // Not allowed to send as the rentals mailbox yet: send from the Hub's address, replies to rentals@
      console.error("[rentals] final price as rentals@ failed, using the Hub address", e instanceof Error ? e.message : e);
      try { await sendEmail(msg); emailed = email; } catch (e2) { console.error("[rentals] final price email", e2 instanceof Error ? e2.message : e2); }
    }
  }
  return { version: v.number, link, emailed };
}

/** The quote as the client was last sent it, for their link (null: not a live link). */
export async function quoteForLink(token: string) {
  if (!validToken(token)) return null;
  const h = await hireByToken(token);
  if (!h) return null;
  const t = hireTotals(h);
  return {
    number: h.number, title: h.title, status: h.status, clientName: h.clientName, outDate: h.outDate, returnDate: h.returnDate, days: t.days,
    delivery: h.delivery, deliveryTo: h.deliveryTo, validUntil: h.validUntil, paymentTerms: h.paymentTerms, terms: h.terms ?? h.entity.rentalTerms ?? null,
    lines: t.priced.map((p, i) => ({ name: h.lines[i].product.name, quantity: h.lines[i].quantity, note: h.lines[i].note, each: p.each, amount: p.amount })),
    charges: h.charges.map(c => ({ description: c.description, quantity: c.quantity, unitPrice: c.unitPrice, amount: Math.round(c.quantity * c.unitPrice * 100) / 100 })),
    totals: h.totals, acceptedAt: h.acceptedAt, acceptedBy: h.acceptedBy, canAccept: h.canAccept, version: h.version,
  };
}
export type LinkQuote = NonNullable<Awaited<ReturnType<typeof quoteForLink>>>;

/** The client accepts by their link. Confirms the hire if the kit is free; else the team is told. */
export async function acceptByLink(token: string, name: string, agree: boolean) {
  if (!name) return { error: "Type your name to accept", status: 400 as const };
  if (!agree) return { error: "Tick that you agree to the hire terms", status: 400 as const };
  const q = await quoteForLink(token);
  if (!q) return { error: "This quote link isn't valid any more. Ask us for an up-to-date one.", status: 404 as const };
  if (!q.canAccept) return { error: q.acceptedAt ? "This quote has already been accepted" : q.status !== "quote" ? "This hire is already confirmed" : "This quote can't be accepted now (it may have run out). Ask us for an up-to-date one.", status: 409 as const };
  const h = (await prisma.rentalHire.findUnique({ where: { quoteToken: token }, select: { id: true, entityId: true, createdById: true, number: true, title: true, clientName: true, outDate: true, returnDate: true, lines: { select: { productId: true, quantity: true, sectionId: true } } } }))!;
  // Only the first acceptance counts, so the team is told once. The latest version sent is the one accepted.
  const claimed = await prisma.rentalHire.updateMany({ where: { id: h.id, acceptedAt: null, status: "quote" }, data: { acceptedAt: new Date(), acceptedBy: `${name} (by the quote link)`, acceptedVersion: q.version } });
  if (!claimed.count) return { error: "This quote has already been accepted", status: 409 as const };
  const short = await shortFor(h.entityId, { id: h.id, outDate: h.outDate, returnDate: h.returnDate, lines: datedFor(h, await sectionsFor(h.id, null), h.lines) });
  let confirmed = false;
  if (!short.length) {
    // Free: booked now, as if the team had pressed Confirm (its crew lines become jobs to fill)
    const ok = await prisma.rentalHire.updateMany({ where: { id: h.id, status: "quote" }, data: { status: "confirmed" } });
    if (ok.count) {
      confirmed = true;
      const actor = h.createdById ?? (await rentalStaff(h.entityId))[0] ?? null;
      await crewLinesToJobs(h.id, actor).catch(e => console.error("[rentals] crew jobs on accept", e));
      await bookingFromHire(h.id, actor).catch(() => null);
    }
  }
  const who = h.clientName ?? name;
  await tellRentalStaff(h, confirmed ? `${who} accepted ${h.number}: it's confirmed` : `${who} accepted ${h.number}: kit is short, sort it and confirm`,
    confirmed ? `${h.title}, accepted by ${name}. The kit was free, so it's booked.` : `${h.title}, accepted by ${name}. Short: ${short.map(s => `${s.name} (${s.free} free, ${s.wanted} wanted)`).join("; ")}`).catch(() => null);
  return { quote: await quoteForLink(token), confirmed };
}
