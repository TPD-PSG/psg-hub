// Events stage 2.5: one contract or variation. PUT { body } changes a draft's wording; { action: "send", to, message,
// email } makes its signing link (and emails it if asked); { action: "withdraw" } takes it back (the link stops
// working). DELETE removes a draft. A signed one never changes: changes after signing go out as variations.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { messageHtml, okEmail } from "@/lib/hsPackMail";
import { canEditContract, contractsJson, newCode } from "@/lib/eventContracts";
import { audit } from "@/lib/audit";

async function load(id: string, cid: string) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!canEditContract(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead and directors change contracts" }, { status: 403 }) };
  const c = await prisma.eventContract.findFirst({ where: { id: Number(cid) || 0, eventRecordId: got.event.id } });
  if (!c) return { error: NextResponse.json({ error: "Contract not found" }, { status: 404 }) };
  return { ...got, c };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; cid: string }> }) {
  const { id, cid } = await params;
  const got = await load(id, cid);
  if ("error" in got) return got.error;
  const { c } = got;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (c.status === "signed") return NextResponse.json({ error: "It's signed: send a variation for any change" }, { status: 409 });
  if (b.action === "withdraw") {
    if (c.status !== "sent") return NextResponse.json({ error: "Only one sent to sign can be taken back" }, { status: 409 });
    await prisma.eventContract.update({ where: { id: c.id }, data: { status: "draft", code: null } });
  } else if (b.action === "send") {
    if (c.status !== "draft" && c.status !== "sent") return NextResponse.json({ error: "This one can't be sent" }, { status: 409 });
    if (!okEmail(b.to)) return NextResponse.json({ error: "Give the client's email address" }, { status: 400 });
    const to = (b.to as string).trim();
    const code = c.code ?? newCode();
    const link = `${process.env.NEXTAUTH_URL ?? new URL(req.url).origin}/event-contract/${code}`;
    let emailed = false;
    if (b.email === true) {
      const message = typeof b.message === "string" ? b.message.trim().slice(0, 5000) : "";
      if (!message) return NextResponse.json({ error: "Write the message to go with it" }, { status: 400 });
      if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up on this Hub: copy the link and send it yourself" }, { status: 503 });
      const me = await prisma.user.findUnique({ where: { id: got.v.userId }, select: { email: true } });
      try {
        await sendEmail({ keep: { kind: "event-contract" }, to, subject: `${c.title} to sign`, html: `${messageHtml(message)}<p><a href="${link}">Read and sign it here</a></p>`, replyTo: me?.email ?? undefined });
        emailed = true;
      } catch { return NextResponse.json({ error: "The email didn't go. Try again, or copy the link and send it yourself." }, { status: 502 }); }
    }
    await prisma.eventContract.update({ where: { id: c.id }, data: { status: "sent", code, sentAt: new Date(), sentTo: to, sentById: got.v.userId, emailed: emailed || c.emailed } });
    await audit({ area: "productions", action: `event ${c.kind} sent to sign`, targetType: "production", targetId: got.event.productionId, productionId: got.event.productionId, label: `${c.title} to ${to}` });
  } else if (typeof b.body === "string") {
    if (c.status !== "draft") return NextResponse.json({ error: "Take it back before changing the wording" }, { status: 409 });
    const body = b.body.trim().slice(0, 60000);
    if (body.length < 20) return NextResponse.json({ error: "The wording is too short" }, { status: 400 });
    await prisma.eventContract.update({ where: { id: c.id }, data: { body } });
  } else return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  return NextResponse.json({ ...(await contractsJson(got.event.id)), canEdit: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; cid: string }> }) {
  const { id, cid } = await params;
  const got = await load(id, cid);
  if ("error" in got) return got.error;
  if (got.c.status !== "draft") return NextResponse.json({ error: got.c.status === "signed" ? "A signed contract stays on record" : "Take it back first" }, { status: 409 });
  await prisma.eventContract.delete({ where: { id: got.c.id } });
  return NextResponse.json({ ...(await contractsJson(got.event.id)), canEdit: true });
}
