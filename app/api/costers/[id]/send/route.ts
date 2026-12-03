// Send a staffing coster for sign-off. POST { route: "client", name, email } emails the producer a
// private link; POST { route: "psg", approverId } asks someone at PSG in the Hub. DELETE takes it
// back (a draft again; the link stops working).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { costerFor, costerOut, emailProducer, newCosterToken } from "@/lib/staffingCosterServer";
import { notify } from "@/lib/clientPortal";
import { costerTotals } from "@/lib/staffingCoster";
import { parseContent } from "@/lib/staffingCosterServer";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  const c = r.coster;
  if (c.status === "signed_off") return NextResponse.json({ error: "It's already signed off. Change it first if it needs signing off again." }, { status: 409 });
  if (!costerTotals(parseContent(c.content)).rows.length) return NextResponse.json({ error: "Add some positions first" }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const base = { status: "sent", sentAt: new Date(), sentContent: c.content, decidedAt: null, decidedBy: null, decisionNote: null };
  const me = await prisma.user.findUnique({ where: { id: r.user.userId }, select: { name: true } });
  const prod = await prisma.production.findUnique({ where: { id: c.productionId }, select: { name: true } });
  let message: string;
  if (b.route === "client") {
    const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : null;
    const email = typeof b.email === "string" ? b.email.trim().toLowerCase().slice(0, 160) : "";
    if (!name || !EMAIL.test(email)) return NextResponse.json({ error: "Give the producer's name and email" }, { status: 400 });
    const u = await prisma.staffingCoster.update({ where: { id: c.id }, data: { ...base, route: "client", sentToName: name, sentToEmail: email, approverId: null, token: newCosterToken() } });
    const emailed = await emailProducer(u, prod?.name ?? "the production", me?.name ?? null);
    message = emailed ? `Emailed to ${name} (${emailed})` : `Saved. Email isn't set up, so send ${name} the link yourself.`;
  } else if (b.route === "psg") {
    const approver = await prisma.user.findFirst({ where: { id: Number(b.approverId) || 0, role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true } });
    if (!approver) return NextResponse.json({ error: "Pick who at PSG signs it off" }, { status: 400 });
    await prisma.staffingCoster.update({ where: { id: c.id }, data: { ...base, route: "psg", approverId: approver.id, sentToName: approver.name, sentToEmail: null, token: null } });
    await notify([approver.id], { title: `Please sign off the staffing coster for ${prod?.name ?? "a production"}`, body: `${c.name}, from ${me?.name ?? "the PM"}`, link: `/productions/${c.productionId}/costers/${c.id}`, kind: "coster_signoff" });
    message = `Sent to ${approver.name ?? "them"} in the Hub`;
  } else return NextResponse.json({ error: "Send it to the producer or to someone at PSG" }, { status: 400 });
  const fresh = await prisma.staffingCoster.findUnique({ where: { id: c.id } });
  return NextResponse.json({ ...(await costerOut(fresh!, r.user)), message });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  if (r.coster.status !== "sent") return NextResponse.json({ error: "It isn't waiting for sign-off" }, { status: 409 });
  const c = await prisma.staffingCoster.update({ where: { id: r.coster.id }, data: { status: "draft", token: null } });
  return NextResponse.json(await costerOut(c, r.user));
}
