// Send a hire quote to the client from the phone app (stage 7d, 10 Dec 2026). { check: true } says what
// would go (to, totals, anything short, when it was last sent) without sending; then { to, message } emails
// the quote's PDF and keeps it as a sent version. Only a quote is sent; staff who can open its rentals space.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { mailConfigured } from "@/lib/mail";
import { EMAIL_RE, loadQuote, quoteCheck, quotePdfBytes, quoteFileName, sendQuote } from "@/lib/hireQuoteSend";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const row = Number.isInteger(id) ? await prisma.rentalHire.findUnique({ where: { id }, select: { id: true, entityId: true, status: true } }) : null;
  if (!row) return notFound();
  const a = await staffForEntity(row.entityId);
  if ("error" in a) return a.error;
  if (row.status !== "quote") return bad("Only a quote is sent: this one is already confirmed or closed");
  const b = await req.json().catch(() => ({}));
  const h = (await loadQuote(row.id))!;
  const to = typeof b.to === "string" && b.to.trim() ? b.to.trim().toLowerCase() : h.clientEmail;
  // The check also makes the PDF, so a quote that can't be made into one is found before sending
  if (b.check === true) return NextResponse.json({ ...quoteCheck(h, to ?? null), pdf: { name: quoteFileName(h), kb: Math.ceil((await quotePdfBytes(h)).length / 1024) } });
  if (!to || !EMAIL_RE.test(to)) return bad("Give the client's email address");
  if (!h.lines.length && !h.charges.length) return bad("There's nothing on this quote yet");
  if (!mailConfigured()) return bad("The Hub can't send email here: send it from the website", 503);
  const message = typeof b.message === "string" && b.message.trim() ? b.message.trim().slice(0, 2000) : null;
  const me = await prisma.user.findUnique({ where: { id: a.user.userId }, select: { name: true, email: true } });
  try {
    const version = await sendQuote(h, to, message, { id: a.user.userId, name: me?.name ?? null, email: me?.email ?? null });
    return NextResponse.json({ sent: true, to, version });
  } catch (e) {
    console.error("[hire quote] send", e instanceof Error ? e.message : e);
    return bad("The email didn't go: try again, or send it from the website", 502);
  }
}
