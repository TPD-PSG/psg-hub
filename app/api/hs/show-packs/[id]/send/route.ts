// Group H&S stage 7 part 2: send the show's H&S pack to a venue before its get-in. POST { tourStopId, to,
// message, pdf }: the whole-pack PDF the page just made (the RAs, method statements and this venue's
// Construction Phase Plan), with an outside consultant's uploaded RAMS attached too. The pack must be
// countersigned. Recorded against the venue with the sign-off it went with, so a later sign-off shows
// "send again".
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail, type MailAttachment } from "@/lib/mail";
import { loadFile } from "@/lib/storage";
import { venueRow } from "@/lib/hsPackParts";
import { fileSafe, messageHtml, okEmail, readPdf } from "@/lib/hsPackMail";
import { sendProblems } from "@/lib/hsShowCore";
import { loadPack } from "../../load";

const MAX_TOTAL = 3_500_000; // base64 characters across the attachments: Microsoft 365 refuses much more in one message

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const { me, pack } = r;
  const stop = sendProblems(pack);
  if (stop.length) return NextResponse.json({ error: stop[0] }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  const v = await venueRow(pack, b.tourStopId == null || b.tourStopId === "" ? null : Number(b.tourStopId));
  if (!v) return NextResponse.json({ error: "Pick one of the show's venues" }, { status: 400 });
  if (!okEmail(b.to)) return NextResponse.json({ error: "Give the venue's email address" }, { status: 400 });
  const message = typeof b.message === "string" ? b.message.trim().slice(0, 5000) : "";
  if (!message) return NextResponse.json({ error: "Write the message to the venue" }, { status: 400 });
  const pdf = readPdf(b.pdf, MAX_TOTAL);
  if (!pdf) return NextResponse.json({ error: "The pack's PDF didn't come through: try again" }, { status: 400 });

  const show = (await prisma.production.findUnique({ where: { id: pack.productionId }, select: { name: true } }))?.name ?? "Show";
  const attachments: MailAttachment[] = [{ name: `${fileSafe(`${show} H&S pack ${v.venue.venueName}`)}.pdf`, contentType: "application/pdf", base64: pdf }];
  if (pack.consultant) {
    for (const f of await prisma.hsPackFile.findMany({ where: { packId: pack.id }, orderBy: { id: "asc" } })) {
      const bytes = await loadFile(f.fileKey, f.data).catch(() => null);
      if (bytes) attachments.push({ name: f.name, contentType: f.mime, base64: bytes.toString("base64") });
    }
  }
  if (attachments.reduce((n, a) => n + a.base64.length, 0) > MAX_TOTAL)
    return NextResponse.json({ error: "The pack is too big to email from the Hub (over about 2.5 MB). Download it, send it yourself, then record it as sent by hand." }, { status: 413 });
  if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up on this Hub: download the pack, send it yourself, then record it as sent by hand" }, { status: 503 });
  try {
    await sendEmail({ keep: { kind: "show-pack" }, to: b.to.trim(), subject: `${show}: H&S pack for ${v.venue.venueName}`, html: messageHtml(message), attachments, replyTo: (await prisma.user.findUnique({ where: { id: me.userId }, select: { email: true } }))?.email ?? undefined });
  } catch {
    return NextResponse.json({ error: "The email didn't go. Try again, or send it yourself and record it as sent by hand." }, { status: 502 });
  }
  await prisma.hsPackVenue.update({ where: { id: v.row.id }, data: { sentAt: new Date(), sentTo: b.to.trim(), sentById: me.userId, sentName: me.name || null, sentCounterAt: pack.counterAt } });
  return NextResponse.json({ ok: true });
}
