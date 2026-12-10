// Group H&S stage 7: a Construction Phase Plan's sign-off (part 4). 1 signed for the client by the show's
// team (production managers carry out functions of the client) once it's complete → 2 reviewed by PSG's
// competent person (or sent back) → 3 countersigned by a director.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { hsLeadIds } from "@/lib/incidents";
import { canEdit, okSignature } from "@/lib/hsRa";
import { cppProblems, readCpp } from "@/lib/hsCppCore";
import { canStep } from "@/lib/hsShowCore";
import { hsAccess } from "@/lib/hsPolicy";
import { loadCpp } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadCpp((await params).id);
  if (r instanceof NextResponse) return r;
  const { me, cpp } = r;
  const access = await hsAccess(me.userId, me.role);
  const who = { userId: me.userId, admin: access.admin, hsEditor: canEdit(access, cpp.pack.companyId) };
  const b = await req.json().catch(() => ({}));
  const name = `${cpp.pack.production.name}: CPP for ${cpp.venueName} (v${cpp.version})`;
  const link = `/health-safety/cpps/${cpp.id}`;
  const now = new Date();

  if (b.step === "client") {
    if (cpp.clientAt) return NextResponse.json({ error: "It's already signed for the client" }, { status: 409 });
    const problems = cppProblems(readCpp(cpp.data));
    if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
    if (!cpp.clientRepName) return NextResponse.json({ error: "Give the client representative's name" }, { status: 400 });
    if (!okSignature(b.signature)) return NextResponse.json({ error: "Sign it first" }, { status: 400 });
    await prisma.hsCpp.update({ where: { id: cpp.id }, data: { clientById: me.userId, clientName: me.name || null, clientSignature: b.signature, clientAt: now, reviewNote: null } });
    const to = cpp.pack.competentUserId ? [cpp.pack.competentUserId] : await hsLeadIds();
    await notify(to.filter(id => id !== me.userId), { kind: "hs_ra", title: `${name}: ready to review`, body: null, link }).catch(() => null);
    return NextResponse.json({ ok: true });
  }
  if (b.step === "reviewed" || b.step === "send_back") {
    if (!canStep("reviewed", who, cpp.pack)) return NextResponse.json({ error: "Only the pack's competent person or an H&S lead reviews it" }, { status: 403 });
    if (!cpp.clientAt || cpp.reviewedAt) return NextResponse.json({ error: cpp.reviewedAt ? "It's already reviewed" : "It's signed for the client first" }, { status: 409 });
    if (b.step === "send_back") {
      const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
      if (!note) return NextResponse.json({ error: "Say what needs checking" }, { status: 400 });
      await prisma.hsCpp.update({ where: { id: cpp.id }, data: { clientById: null, clientName: null, clientSignature: null, clientAt: null, reviewNote: note } });
      await notify([cpp.clientById].filter(id => id && id !== me.userId), { kind: "hs_ra", title: `${name}: sent back to check`, body: note, link }).catch(() => null);
      return NextResponse.json({ ok: true });
    }
    if (!cpp.pack.competentName || !cpp.pack.competentQual) return NextResponse.json({ error: "Give the pack's competent person (name and qualification) first" }, { status: 400 });
    await prisma.hsCpp.update({ where: { id: cpp.id }, data: { reviewedById: me.userId, reviewedName: me.name || cpp.pack.competentName, reviewedAt: now, reviewNote: null } });
    const directors = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
    await notify(directors.filter(id => id !== me.userId), { kind: "hs_ra", title: `${name}: ready to countersign`, body: null, link }).catch(() => null);
    return NextResponse.json({ ok: true });
  }
  if (b.step === "countersign") {
    if (!canStep("countersign", who, cpp.pack)) return NextResponse.json({ error: "Only a director (an admin) countersigns" }, { status: 403 });
    if (!cpp.reviewedAt || cpp.counterAt) return NextResponse.json({ error: cpp.counterAt ? "It's already countersigned" : "PSG's competent person reviews it first" }, { status: 409 });
    if (!okSignature(b.signature)) return NextResponse.json({ error: "Sign it first" }, { status: 400 });
    await prisma.hsCpp.update({ where: { id: cpp.id }, data: { counterById: me.userId, counterName: me.name || null, counterSignature: b.signature, counterAt: now } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
