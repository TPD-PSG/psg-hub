// Events stage 2.4: send the sign-off pack to the SAG or the venue. POST { to, message, pdf, plans }: the PDF the
// page just made, with the site plans attached if asked. The H&S pack must be countersigned by a director first.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { mailConfigured, sendEmail, type MailAttachment } from "@/lib/mail";
import { loadFile } from "@/lib/storage";
import { fileSafe, messageHtml, okEmail, readPdf } from "@/lib/hsPackMail";
import { canEditSafety } from "@/lib/eventSafety";
import { signoffJson, type SignoffSend } from "@/lib/eventSignoff";
import { audit } from "@/lib/audit";

const MAX_TOTAL = 3_500_000; // base64 characters: Microsoft 365 refuses much more in one message

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditSafety(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team can send the sign-off pack" }, { status: 403 });
  const x = await signoffJson(got.event.id, got.event.productionId);
  if (!x) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (!x.pack?.countersigned) return NextResponse.json({ error: "The H&S pack needs a director's countersign before the sign-off pack goes out" }, { status: 409 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (!okEmail(b.to)) return NextResponse.json({ error: "Give the SAG's or venue's email address" }, { status: 400 });
  const message = typeof b.message === "string" ? b.message.trim().slice(0, 5000) : "";
  if (!message) return NextResponse.json({ error: "Write the message to go with the pack" }, { status: 400 });
  const pdf = readPdf(b.pdf, MAX_TOTAL);
  if (!pdf) return NextResponse.json({ error: "The pack's PDF didn't come through: try again" }, { status: 400 });

  const attachments: MailAttachment[] = [{ name: `${fileSafe(`${x.event.name} sign-off pack`)}.pdf`, contentType: "application/pdf", base64: pdf }];
  if (b.plans === true && x.sitePlans.length) {
    for (const d of await prisma.productionDocument.findMany({ where: { id: { in: x.sitePlans.map(s => s.id) }, productionId: got.event.productionId } })) {
      const bytes = await loadFile(d.fileKey, d.data).catch(() => null);
      if (bytes) attachments.push({ name: d.name, contentType: d.mime, base64: bytes.toString("base64") });
    }
  }
  if (attachments.reduce((n, a) => n + a.base64.length, 0) > MAX_TOTAL)
    return NextResponse.json({ error: "The pack and plans are too big to email from the Hub (over about 2.5 MB). Leave the plans off, or download the pack and send it yourself." }, { status: 413 });
  if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up on this Hub: download the pack and send it yourself" }, { status: 503 });
  const me = await prisma.user.findUnique({ where: { id: got.v.userId }, select: { name: true, email: true } });
  try {
    await sendEmail({ keep: { kind: "event-signoff" }, to: (b.to as string).trim(), subject: `${x.event.name}: event sign-off pack`, html: messageHtml(message), attachments, replyTo: me?.email ?? undefined });
  } catch {
    return NextResponse.json({ error: "The email didn't go. Try again, or download the pack and send it yourself." }, { status: 502 });
  }
  const sends: SignoffSend[] = [...x.sends, { at: new Date().toISOString(), to: (b.to as string).trim(), by: me?.name ?? null, plans: attachments.length - 1 }].slice(-30);
  await prisma.eventRecord.update({ where: { id: got.event.id }, data: { signoffSends: JSON.stringify(sends) } });
  await audit({ area: "productions", action: "event sign-off pack sent", targetType: "production", targetId: got.event.productionId, productionId: got.event.productionId, label: (b.to as string).trim() });
  return NextResponse.json({ ok: true, sends });
}
