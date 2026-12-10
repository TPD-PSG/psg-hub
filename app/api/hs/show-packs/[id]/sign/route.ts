// Group H&S stage 7: a show pack's sign-off. 1 the production manager marks it written (every RA
// complete) → 2 PSG's competent person reviews it (or sends it back with what to check) → 3 a director
// countersigns with Hub e-sign; anything still High after controls needs the director to agree the
// extra actions first. 4, read and signed by the company and crew, follows: countersigning brings the
// crew booked and the show's team onto the read list and asks everyone with a login to read and sign it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { hsLeadIds } from "@/lib/incidents";
import { okSignature } from "@/lib/hsRa";
import { packDetail } from "@/lib/hsShow";
import { syncReaders, tellReaders } from "@/lib/hsPackParts";
import { canStep } from "@/lib/hsShowCore";
import { loadPack } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const { me, pack } = r;
  const d = (await packDetail(pack.productionId, me.userId, me.role))!;
  const who = { userId: me.userId, admin: d.me.admin, hsEditor: d.me.hsEditor };
  const b = await req.json().catch(() => ({}));
  const show = d.pack.production.name;
  const link = `/productions/${pack.productionId}?section=hs`;
  const now = new Date();

  if (b.step === "written") {
    if (pack.writtenAt) return NextResponse.json({ error: "It's already marked written" }, { status: 409 });
    if (d.problems.length) return NextResponse.json({ error: d.problems[0], problems: d.problems }, { status: 400 });
    await prisma.hsShowPack.update({ where: { id: pack.id }, data: { writtenById: me.userId, writtenName: me.name || null, writtenAt: now, reviewNote: null } });
    const to = pack.competentUserId ? [pack.competentUserId] : await hsLeadIds();
    await notify(to.filter(id => id !== me.userId), { kind: "hs_ra", title: `${show}: H&S pack ready to review`, body: null, link }).catch(() => null);
    return NextResponse.json({ ok: true });
  }

  if (b.step === "reviewed" || b.step === "send_back") {
    if (!canStep("reviewed", who, pack)) return NextResponse.json({ error: "Only the pack's competent person or an H&S lead reviews it" }, { status: 403 });
    if (!pack.writtenAt || pack.reviewedAt) return NextResponse.json({ error: pack.reviewedAt ? "It's already reviewed" : "The production manager marks it written first" }, { status: 409 });
    if (b.step === "send_back") {
      const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
      if (!note) return NextResponse.json({ error: "Say what needs checking" }, { status: 400 });
      await prisma.hsShowPack.update({ where: { id: pack.id }, data: { writtenById: null, writtenName: null, writtenAt: null, reviewNote: note } });
      await notify([pack.writtenById].filter(id => id && id !== me.userId), { kind: "hs_ra", title: `${show}: H&S pack sent back to check`, body: note, link }).catch(() => null);
      return NextResponse.json({ ok: true });
    }
    if (!pack.competentName || !pack.competentQual) return NextResponse.json({ error: "Give the competent person's name and qualification first" }, { status: 400 });
    await prisma.hsShowPack.update({ where: { id: pack.id }, data: { reviewedById: me.userId, reviewedName: me.name || pack.competentName, reviewedAt: now, reviewNote: null } });
    const directors = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
    await notify(directors.filter(id => id !== me.userId), { kind: "hs_ra", title: `${show}: H&S pack ready to countersign${d.high.length ? " (still HIGH after controls)" : ""}`, body: null, link }).catch(() => null);
    return NextResponse.json({ ok: true });
  }

  if (b.step === "countersign") {
    if (!canStep("countersign", who, pack)) return NextResponse.json({ error: "Only a director (an admin) countersigns a show pack" }, { status: 403 });
    if (!pack.reviewedAt || pack.counterAt) return NextResponse.json({ error: pack.counterAt ? "It's already countersigned" : "PSG's competent person reviews it first" }, { status: 409 });
    if (d.problems.length) return NextResponse.json({ error: d.problems[0], problems: d.problems }, { status: 400 });
    if (d.high.length && b.agreeHigh !== true) return NextResponse.json({ error: `Still HIGH after controls: ${d.high.map(h => h.ref).join(", ")}. Agree the extra actions to countersign.`, high: d.high }, { status: 409 });
    if (!okSignature(b.signature)) return NextResponse.json({ error: "Sign it first" }, { status: 400 });
    await prisma.hsShowPack.update({ where: { id: pack.id }, data: { counterById: me.userId, counterName: me.name || null, counterSignature: b.signature, counterAt: now, highAgreed: d.high.length > 0 } });
    await notify([pack.writtenById, pack.reviewedById].filter(id => id && id !== me.userId), { kind: "hs_ra", title: `${show}: H&S pack countersigned`, body: null, link }).catch(() => null);
    await syncReaders({ ...pack, counterAt: null }, show);
    const unsigned = await prisma.hsPackReader.findMany({ where: { packId: pack.id, signedAt: null, userId: { not: null } }, select: { userId: true } });
    await tellReaders(unsigned.map(u => u.userId!), show, pack.id);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown step" }, { status: 400 });
}
