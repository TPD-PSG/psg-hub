// Group H&S stage 7: a method statement's sign-off, the same steps as the pack: written (complete) →
// reviewed by the pack's competent person or an H&S lead (or sent back) → countersigned by a director.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { hsLeadIds } from "@/lib/incidents";
import { okSignature } from "@/lib/hsRa";
import { msDetail } from "@/lib/hsShowMs";
import { canStep } from "@/lib/hsShowCore";
import { loadMs } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadMs((await params).id);
  if (r instanceof NextResponse) return r;
  const { me, ms } = r;
  const d = (await msDetail(ms.id, me.userId, me.role))!;
  const who = { userId: me.userId, admin: d.me.admin, hsEditor: d.me.hsEditor };
  const b = await req.json().catch(() => ({}));
  const name = `${ms.pack.production.name}: MS ${ms.number} ${ms.title}`;
  const link = `/health-safety/method-statements/${ms.id}`;
  const now = new Date();

  if (b.step === "written") {
    if (ms.writtenAt) return NextResponse.json({ error: "It's already marked written" }, { status: 409 });
    if (d.problems.length) return NextResponse.json({ error: d.problems[0], problems: d.problems }, { status: 400 });
    await prisma.hsMethodStatement.update({ where: { id: ms.id }, data: { writtenById: me.userId, writtenName: me.name || null, writtenAt: now, reviewNote: null } });
    const to = ms.pack.competentUserId ? [ms.pack.competentUserId] : await hsLeadIds();
    await notify(to.filter(id => id !== me.userId), { kind: "hs_ra", title: `${name}: ready to review`, body: null, link }).catch(() => null);
    return NextResponse.json({ ok: true });
  }
  if (b.step === "reviewed" || b.step === "send_back") {
    if (!canStep("reviewed", who, ms.pack)) return NextResponse.json({ error: "Only the pack's competent person or an H&S lead reviews it" }, { status: 403 });
    if (!ms.writtenAt || ms.reviewedAt) return NextResponse.json({ error: ms.reviewedAt ? "It's already reviewed" : "It's marked written first" }, { status: 409 });
    if (b.step === "send_back") {
      const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
      if (!note) return NextResponse.json({ error: "Say what needs checking" }, { status: 400 });
      await prisma.hsMethodStatement.update({ where: { id: ms.id }, data: { writtenById: null, writtenName: null, writtenAt: null, reviewNote: note } });
      await notify([ms.writtenById].filter(id => id && id !== me.userId), { kind: "hs_ra", title: `${name}: sent back to check`, body: note, link }).catch(() => null);
      return NextResponse.json({ ok: true });
    }
    if (!ms.pack.competentName || !ms.pack.competentQual) return NextResponse.json({ error: "Give the pack's competent person (name and qualification) first" }, { status: 400 });
    await prisma.hsMethodStatement.update({ where: { id: ms.id }, data: { reviewedById: me.userId, reviewedName: me.name || ms.pack.competentName, reviewedAt: now, reviewNote: null } });
    const directors = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
    await notify(directors.filter(id => id !== me.userId), { kind: "hs_ra", title: `${name}: ready to countersign`, body: null, link }).catch(() => null);
    return NextResponse.json({ ok: true });
  }
  if (b.step === "countersign") {
    if (!canStep("countersign", who, ms.pack)) return NextResponse.json({ error: "Only a director (an admin) countersigns" }, { status: 403 });
    if (!ms.reviewedAt || ms.counterAt) return NextResponse.json({ error: ms.counterAt ? "It's already countersigned" : "PSG's competent person reviews it first" }, { status: 409 });
    if (!okSignature(b.signature)) return NextResponse.json({ error: "Sign it first" }, { status: 400 });
    await prisma.hsMethodStatement.update({ where: { id: ms.id }, data: { counterById: me.userId, counterName: me.name || null, counterSignature: b.signature, counterAt: now } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
