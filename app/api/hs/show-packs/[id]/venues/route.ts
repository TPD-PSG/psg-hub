// Group H&S stage 7 part 2: a venue on the show's pack. POST { tourStopId, action }:
// "ask" emails the venue for its own RAMS (to, message), "asked_by_hand" records that it was asked another
// way, "sent_by_hand" records the pack went to the venue outside the Hub (it must be countersigned).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { venueRow } from "@/lib/hsPackParts";
import { messageHtml, okEmail } from "@/lib/hsPackMail";
import { sendProblems } from "@/lib/hsShowCore";
import { loadPack } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const { me, pack } = r;
  const b = await req.json().catch(() => ({}));
  const tourStopId = b.tourStopId == null || b.tourStopId === "" ? null : Number(b.tourStopId);
  const v = await venueRow(pack, tourStopId);
  if (!v) return NextResponse.json({ error: "Pick one of the show's venues" }, { status: 400 });
  const now = new Date();

  if (b.action === "ask") {
    if (!okEmail(b.to)) return NextResponse.json({ error: "Give the venue's email address" }, { status: 400 });
    const message = typeof b.message === "string" ? b.message.trim().slice(0, 5000) : "";
    if (!message) return NextResponse.json({ error: "Write the message to the venue" }, { status: 400 });
    if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up on this Hub: ask the venue yourself, then tick \"Asked\"" }, { status: 503 });
    const show = (await prisma.production.findUnique({ where: { id: pack.productionId }, select: { name: true } }))?.name ?? "";
    try {
      await sendEmail({ to: b.to.trim(), subject: `${show} at ${v.venue.venueName}: your venue's RAMS`, html: messageHtml(message), replyTo: (await prisma.user.findUnique({ where: { id: me.userId }, select: { email: true } }))?.email ?? undefined });
    } catch {
      return NextResponse.json({ error: "The email didn't go. Try again, or ask the venue yourself and tick \"Asked\"" }, { status: 502 });
    }
    await prisma.hsPackVenue.update({ where: { id: v.row.id }, data: { askedAt: now, askedTo: b.to.trim() } });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "asked_by_hand") {
    await prisma.hsPackVenue.update({ where: { id: v.row.id }, data: { askedAt: now, askedTo: "by hand" } });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "sent_by_hand") {
    const stop = sendProblems(pack);
    if (stop.length) return NextResponse.json({ error: stop[0] }, { status: 409 });
    await prisma.hsPackVenue.update({ where: { id: v.row.id }, data: { sentAt: now, sentTo: null, sentById: me.userId, sentName: me.name || null, sentCounterAt: pack.counterAt } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
