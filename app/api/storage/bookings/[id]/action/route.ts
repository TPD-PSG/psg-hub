// Storage, stage 2 (9 Dec 2026): move a booking on. send (the quote, by email with its link), confirm
// (blocked if another firm booking has the space on those dates), pencil, cancel, live (items in),
// extend (more minimum weeks), notice (the client gives notice: it ends after the notice, never inside
// the minimum term), withdrawNotice, end.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { BOOKING_SELECT, clashesFor, newToken, storageRates } from "@/lib/storageBookingServer";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { actionsFor, dayOf, endAfterNotice, gbp, quoteData, quoteMoney, STATUS_LABEL } from "@/lib/storageBookingCore";

export const dynamic = "force-dynamic";
const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const dateArg = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : v === undefined ? dayOf(new Date()) : null);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const raw = (await params).id;
  const id = /^\d+$/.test(raw) ? Number(raw) : 0;
  const b = id ? await prisma.storageBooking.findUnique({ where: { id }, select: { ...BOOKING_SELECT, quoteToken: true } }) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "");
  if (!actionsFor(b.status).includes(action)) return NextResponse.json({ error: `A booking that's ${STATUS_LABEL[b.status]?.toLowerCase() ?? b.status} can't do that` }, { status: 409 });
  const now = new Date();
  let data: Record<string, unknown> = {};
  let emailed: string | null = null;

  if (action === "send") {
    const to = typeof body.to === "string" && body.to.trim() ? body.to.trim() : b.contactEmail ?? b.client?.billingEmail ?? null;
    const token = b.quoteToken ?? newToken();
    data = { status: "quote", quoteToken: token, quoteSentAt: now };
    if (to && mailConfigured()) {
      const rates = await storageRates();
      const q = quoteData(b, rates), m = quoteMoney(q);
      const link = `${ORIGIN()}/storage-quote/${token}`;
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
        <p>Hello${b.contactName ? ` ${esc(b.contactName.split(/\s+/)[0])}` : ""},</p>
        <p>Here is our storage quote ${esc(b.number)}${b.forWhat ? ` for ${esc(b.forWhat)}` : ""}: ${esc(b.spaces.map(s => s.space.code).join(", "))}, ${esc(gbp(m.weekly))} + VAT a week, from ${esc(new Date(b.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }))}.</p>
        <p>The link shows the full quote and our storage terms, and you can accept it there.</p>
        <p><a href="${link}" style="display:inline-block;background:#000c3b;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">See the quote</a></p>
        <p style="color:#5f626a;font-size:12px">Production Solutions Group · Storage</p></div>`;
      try { await sendEmail({ to, subject: `Storage quote ${b.number}`, html }); emailed = to; } catch (e) { console.error("[storage quote] email", e instanceof Error ? e.message : e); }
    }
  } else if (action === "confirm") {
    const clash = await clashesFor(b.spaces.map(s => s.spaceId), { id: b.id, startDate: b.startDate, endDate: b.endDate });
    if (clash.firm.length) return NextResponse.json({ error: `Can't confirm: ${clash.firm.join("; ")}` }, { status: 409 });
    const bad = await prisma.storageSpace.findFirst({ where: { id: { in: b.spaces.map(s => s.spaceId) }, OR: [{ planned: true }, { outOfUse: true }] }, select: { code: true } });
    if (bad) return NextResponse.json({ error: `Can't confirm: ${bad.code} is planned or out of use` }, { status: 409 });
    data = { status: "confirmed", confirmedAt: now };
  } else if (action === "pencil") {
    data = { status: "pencil", acceptedAt: null, acceptedBy: null };
  } else if (action === "cancel") {
    data = { status: "cancelled" };
  } else if (action === "live") {
    data = { status: "live", liveAt: now };
  } else if (action === "extend") {
    const weeks = Number(body.weeks);
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 520) return NextResponse.json({ error: "Extend by a whole number of weeks, 1 to 520" }, { status: 400 });
    const minWeeks = b.minWeeks + weeks;
    data = { minWeeks, ...(b.status === "ending" && b.noticeGivenAt ? { endDate: endAfterNotice(b.noticeGivenAt, b.startDate, minWeeks, b.noticeWeeks) } : {}) };
  } else if (action === "notice") {
    const given = dateArg(body.date);
    if (!given) return NextResponse.json({ error: "Give the date notice was given" }, { status: 400 });
    data = { status: "ending", noticeGivenAt: given, endDate: endAfterNotice(given, b.startDate, b.minWeeks, b.noticeWeeks) };
  } else if (action === "withdrawNotice") {
    data = { status: "live", noticeGivenAt: null, endDate: null };
  } else if (action === "end") {
    const on = dateArg(body.date);
    if (!on) return NextResponse.json({ error: "Give the date it ended" }, { status: 400 });
    if (on < dayOf(b.startDate)) return NextResponse.json({ error: "It can't end before it started" }, { status: 400 });
    data = { status: "ended", endDate: on };
  }
  await prisma.storageBooking.update({ where: { id: b.id }, data });
  const fresh = (await prisma.storageBooking.findUnique({ where: { id: b.id }, select: { ...BOOKING_SELECT, quoteToken: true } }))!;
  return NextResponse.json({ booking: fresh, emailed, link: fresh.quoteToken ? `/storage-quote/${fresh.quoteToken}` : null });
}
