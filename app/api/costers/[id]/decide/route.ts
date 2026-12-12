// The PSG person asked to sign off a staffing coster (or an admin): POST { decision: "approve" | "changes", note? }.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { costerFor, costerOut, decide } from "@/lib/staffingCosterServer";
import { canPayAlone } from "@/lib/approvalLimits";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  const c = r.coster;
  if (c.status !== "sent" || c.route !== "psg") return NextResponse.json({ error: "It isn't waiting for sign-off at PSG" }, { status: 409 });
  if (r.user.userId !== c.approverId && r.user.role !== "admin") return NextResponse.json({ error: "Only the person asked (or an admin) can sign it off" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  // Not your own coster (13 Dec 2026, round 5 audit), unless you can pay alone
  if (b.decision === "approve" && c.createdById === r.user.userId && !(await canPayAlone({ id: r.user.userId, role: r.user.role ?? "" })))
    return NextResponse.json({ error: "You made this coster, so someone else signs it off" }, { status: 403 });
  if (b.decision !== "approve" && b.decision !== "changes") return NextResponse.json({ error: "Sign it off or ask for changes" }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null;
  if (b.decision === "changes" && !note) return NextResponse.json({ error: "Say what needs changing" }, { status: 400 });
  const me = await prisma.user.findUnique({ where: { id: r.user.userId }, select: { name: true } });
  if (!(await decide(c, b.decision, me?.name ?? "PSG", note))) return NextResponse.json({ error: "It's already been answered" }, { status: 409 });
  return NextResponse.json(await costerOut((await prisma.staffingCoster.findUnique({ where: { id: c.id } }))!, r.user));
}
