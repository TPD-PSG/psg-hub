// Events stage 2.8: send a proposal. POST { to, email, message } locks it and makes its link (emailed if asked; else
// copy the link). DELETE takes back a sent one that hasn't been opened or accepted (the link stops working).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { messageHtml, okEmail } from "@/lib/hsPackMail";
import { canEditProposals, proposalJson, readSections } from "@/lib/eventProposals";
import { proposalGaps } from "@/lib/eventProposalCore";
import { markSent } from "@/lib/eventProposalFlow";

async function load(pid: string) {
  const v = await eventsViewer();
  if ("error" in v) return v;
  if (!canEditProposals(v.eventsRole)) return { error: NextResponse.json({ error: "Only the events team sends proposals" }, { status: 403 }) };
  const p = await prisma.eventProposal.findUnique({ where: { id: Number(pid) || 0 } });
  if (!p) return { error: NextResponse.json({ error: "Proposal not found" }, { status: 404 }) };
  return { v, p };
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ pid: string }> }) {
  const got = await load((await params).pid);
  if ("error" in got) return got.error;
  const { v, p } = got;
  if (p.status !== "draft" && p.status !== "sent") return NextResponse.json({ error: p.status === "accepted" ? "It's been accepted" : "This version can't be sent" }, { status: 409 });
  const gaps = proposalGaps(readSections(p.sections));
  if (gaps.length) return NextResponse.json({ error: `Before it goes: ${gaps.join("; ").toLowerCase()}` }, { status: 400 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (!okEmail(b.to)) return NextResponse.json({ error: "Give the client's email address" }, { status: 400 });
  const to = (b.to as string).trim();
  let emailed = false;
  const sent = await markSent(p.id, v.userId, to, false);
  if (!sent) return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
  const link = `${process.env.NEXTAUTH_URL ?? new URL(req.url).origin}/event-proposal/${sent.code}`;
  if (b.email === true) {
    const message = typeof b.message === "string" ? b.message.trim().slice(0, 5000) : "";
    const undo = () => prisma.eventProposal.update({ where: { id: p.id }, data: { status: p.status, sentAt: p.sentAt, sentTo: p.sentTo } });
    if (!message) { await undo(); return NextResponse.json({ error: "Write the message to go with it" }, { status: 400 }); }
    if (!mailConfigured()) { await undo(); return NextResponse.json({ error: "Email isn't set up on this Hub: copy the link and send it yourself" }, { status: 503 }); }
    const me = await prisma.user.findUnique({ where: { id: v.userId }, select: { email: true } });
    try {
      await sendEmail({ keep: { kind: "event-proposal" }, to, subject: `Our proposal: ${p.title}`, html: `${messageHtml(message)}<p><a href="${link}">See the proposal</a></p>`, replyTo: me?.email ?? undefined });
      emailed = true;
      await prisma.eventProposal.update({ where: { id: p.id }, data: { emailed: true } });
    } catch { await undo(); return NextResponse.json({ error: "The email didn't go. Try again, or copy the link and send it yourself." }, { status: 502 }); }
  }
  return NextResponse.json({ ...(await proposalJson(p.id)), canEdit: true, emailed });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ pid: string }> }) {
  const got = await load((await params).pid);
  if ("error" in got) return got.error;
  if (got.p.status !== "sent") return NextResponse.json({ error: "Only a sent proposal can be taken back" }, { status: 409 });
  if (got.p.openedAt) return NextResponse.json({ error: "The client has opened it: make a new version instead" }, { status: 409 });
  await prisma.eventProposal.update({ where: { id: got.p.id }, data: { status: "draft", code: null, sentAt: null, sentTo: null } });
  return NextResponse.json({ ...(await proposalJson(got.p.id)), canEdit: true });
}
