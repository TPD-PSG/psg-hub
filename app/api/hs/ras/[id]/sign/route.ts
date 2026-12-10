// Group H&S stage 3 (10 Dec 2026): sign-off. The assessor signs a finished draft; then someone else
// countersigns and it's in force for a year. Both need every field filled and the checks met. One
// still High after controls can only be countersigned by an admin (a director).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { okSignature, type RaDetail } from "@/lib/hsRa";
import { reviewFrom, signOffProblems, stillHigh, type HazardRow } from "@/lib/hsRaCore";
import { loadRa } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadRa((await params).id);
  if (r instanceof NextResponse) return r;
  const { d, me } = r;
  const ra = d.ra;
  const b = await req.json().catch(() => ({}));
  if (!okSignature(b.signature)) return NextResponse.json({ error: "Sign it first" }, { status: 400 });
  const position = typeof b.position === "string" && b.position.trim() ? b.position.trim().slice(0, 120) : null;
  if (!position) return NextResponse.json({ error: "Give your position" }, { status: 400 });
  const problems = signOffProblems({ ...ra, hazards: ra.hazards as HazardRow[] }, d.bands);
  if (problems.length) return NextResponse.json({ error: problems[0].text, problems }, { status: 400 });
  const name = d.me.name || me.name;

  if (b.as === "assessor") {
    if (!d.me.edit) return NextResponse.json({ error: "Only admins and the H&S leads sign assessments" }, { status: 403 });
    if (ra.status !== "draft") return NextResponse.json({ error: "Only a draft is signed by the assessor" }, { status: 409 });
    await prisma.hsRiskAssessment.update({ where: { id: ra.id }, data: { assessedById: me.userId, assessedName: name, assessedPosition: position, assessedSignature: b.signature, assessedAt: new Date() } });
    // Tell whoever can countersign (a director when it's still High)
    const high = stillHigh(ra.hazards as HazardRow[], d.bands);
    const to = await countersigners(d, high);
    await notify(to.filter(id => id !== me.userId), { kind: "hs_ra", title: `${ra.ref} ${ra.title}: ready to countersign${high ? " (still HIGH after controls)" : ""}`, body: null, link: `/health-safety/risk-assessments/${ra.id}` }).catch(() => null);
    return NextResponse.json({ ok: true });
  }

  if (b.as === "countersign") {
    if (!d.me.edit) return NextResponse.json({ error: "Only admins and the H&S leads countersign" }, { status: 403 });
    if (ra.status !== "draft" && ra.status !== "current") return NextResponse.json({ error: "There's nothing to countersign" }, { status: 409 });
    if (!ra.assessedAt) return NextResponse.json({ error: "The assessor signs it first" }, { status: 409 });
    if (ra.counterAt && ra.status === "current") return NextResponse.json({ error: "It's already countersigned" }, { status: 409 });
    if (ra.assessedById === me.userId) return NextResponse.json({ error: "Someone other than the assessor countersigns it" }, { status: 409 });
    if (stillHigh(ra.hazards as HazardRow[], d.bands) && !d.me.admin) return NextResponse.json({ error: "It's still HIGH after controls: only a director (an admin) can countersign it" }, { status: 403 });
    const now = new Date();
    await prisma.hsRiskAssessment.update({ where: { id: ra.id }, data: {
      status: "current", counterById: me.userId, counterName: name, counterPosition: position, counterSignature: b.signature, counterAt: now,
      reviewDue: ra.reviewDue && ra.reviewDue > now ? ra.reviewDue : reviewFrom(now), reviewReason: null,
    } });
    // Everyone on the read list with a login is asked to read and sign it
    const readers = ra.readers.filter(x => x.userId && !x.signedAt).map(x => x.userId!);
    await notify(readers, { kind: "hs_ra", title: `Please read and sign ${ra.ref} ${ra.title}`, body: null, link: `/health-safety/risk-assessments/${ra.id}` }).catch(() => null);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Sign as assessor or countersign?" }, { status: 400 });
}

async function countersigners(d: RaDetail, high: boolean) {
  const admins = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
  if (high) return admins;
  const leads = (await prisma.hsRole.findMany({ where: { companyId: d.ra.companyId, userId: { not: null } }, select: { userId: true } })).map(x => x.userId!);
  return leads.length ? leads : admins;
}
