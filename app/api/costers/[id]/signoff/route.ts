// Record that a staffing coster was agreed outside the Hub (by email or on the phone):
// POST { agreedBy, date?, note? }. Signed off as it stands now.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { costerFor, costerOut, decide } from "@/lib/staffingCosterServer";
import { costerTotals } from "@/lib/staffingCoster";
import { parseContent } from "@/lib/staffingCosterServer";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  const c = r.coster;
  if (c.status === "signed_off") return NextResponse.json({ error: "It's already signed off" }, { status: 409 });
  // Round 4 audit: not while it's out for sign-off (take it back first), and only admins, people who
  // can set up productions, or the named approver can record an outside agreement
  if (c.status === "sent") return NextResponse.json({ error: "It's waiting for sign-off. Take it back first if it was agreed another way." }, { status: 409 });
  if (r.user.role !== "admin" && !r.user.canSetup && r.user.userId !== c.approverId) return NextResponse.json({ error: "Ask an admin or the person who signs off costers to record this" }, { status: 403 });
  if (!costerTotals(parseContent(c.content)).rows.length) return NextResponse.json({ error: "Add some positions first" }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const agreedBy = typeof b.agreedBy === "string" && b.agreedBy.trim() ? b.agreedBy.trim().slice(0, 80) : null;
  if (!agreedBy) return NextResponse.json({ error: "Say who agreed it" }, { status: 400 });
  let when = new Date();
  if (b.date) {
    when = new Date(`${String(b.date).slice(0, 10)}T12:00:00Z`);
    if (isNaN(when.getTime()) || when.getTime() > Date.now() + 86_400_000) return NextResponse.json({ error: "The date it was agreed can't be in the future" }, { status: 400 });
  }
  const me = await prisma.user.findUnique({ where: { id: r.user.userId }, select: { name: true } });
  const note = [typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 900) : null, `Recorded by ${me?.name ?? "PSG"}`].filter(Boolean).join(" · ");
  await prisma.staffingCoster.update({ where: { id: c.id }, data: { route: "manual", sentContent: c.content } });
  if (!(await decide({ ...c, route: "manual" }, "approve", agreedBy, note))) return NextResponse.json({ error: "It's already been answered" }, { status: 409 });
  await prisma.staffingCoster.update({ where: { id: c.id }, data: { decidedAt: when } });
  return NextResponse.json(await costerOut((await prisma.staffingCoster.findUnique({ where: { id: c.id } }))!, r.user));
}
