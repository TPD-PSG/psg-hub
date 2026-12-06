// One award (stage 3d-3). PUT: change its details and the entry (an approved entry that's changed
// goes back to Drafting, to be approved again). PATCH { action }: "draft" (the bot drafts the entry
// from Hub facts only), "approve" (the brand's approver), "entered" (someone entered it on the
// organiser's site), "result" with { outcome: shortlisted | won | not_won }, "skip", "reopen".
// DELETE: remove it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, seesBrand } from "@/lib/marketing";
import { awardInput, entryInput, readEntry, readGaps } from "@/lib/marketingAwardsCore";
import { brandIdsOf } from "@/lib/marketingEmailCore";
import { AWARD_SELECT, draftEntry } from "@/lib/marketingAwards";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const a = Number.isInteger(id) ? await prisma.marketingAward.findUnique({ where: { id }, select: AWARD_SELECT }) : null;
  if (!a || !(await seesBrand(m, a.brandId))) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, a };
}
async function reload(id: number) {
  const a = await prisma.marketingAward.findUnique({ where: { id }, select: AWARD_SELECT });
  return a && { ...a, caseStudyIds: brandIdsOf(a.caseStudyIds), entry: readEntry(a.entry), gaps: readGaps(a.gaps) };
}
const audit = (userId: number, action: string, a: { name: string; brand: { name: string } }, detail?: string) =>
  prisma.marketingAudit.create({ data: { action, userId, brandName: a.brand.name, channel: "award", title: a.name.slice(0, 200), detail } }).catch(() => {});

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const b = await req.json().catch(() => ({}));
  const r = awardInput(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const data: Record<string, unknown> = { ...r, caseStudyIds: JSON.stringify(r.caseStudyIds) };
  if (b.entry !== undefined) {
    if (!["idea", "drafting", "approved"].includes(l.a.status)) return NextResponse.json({ error: "It's been entered: the entry can't be changed now" }, { status: 409 });
    const e = entryInput(b.entry);
    if ("error" in e) return NextResponse.json({ error: e.error }, { status: 400 });
    const was = JSON.stringify(readEntry(l.a.entry));
    if (JSON.stringify(e) !== was) {
      data.entry = JSON.stringify(e);
      if (l.a.status !== "drafting") Object.assign(data, { status: "drafting", approvedById: null, approvedAt: null });
    }
  }
  await prisma.marketingAward.update({ where: { id: l.a.id }, data });
  return NextResponse.json(await reload(l.a.id));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const { action, outcome } = await req.json().catch(() => ({}));
  const { a, m } = l;
  if (action === "draft") {
    if (!["idea", "drafting"].includes(a.status)) return NextResponse.json({ error: "Only an entry still being drafted can be redrafted" }, { status: 409 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Claude isn't set up on this server: write it yourself" }, { status: 503 });
    try {
      const e = await draftEntry(a.id);
      await prisma.marketingAward.update({ where: { id: a.id }, data: { entry: JSON.stringify(e.answers), gaps: JSON.stringify(e.gaps), status: "drafting" } });
    } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
  } else if (action === "approve") {
    if (!(await approvesBrand(m, a.brandId))) return NextResponse.json({ error: "Only the brand's approver can approve it" }, { status: 403 });
    if (a.status !== "drafting" || !readEntry(a.entry).some(x => x.answer.trim())) return NextResponse.json({ error: "Write or draft the entry first" }, { status: 409 });
    await prisma.marketingAward.update({ where: { id: a.id }, data: { status: "approved", approvedById: m.userId, approvedAt: new Date() } });
    await audit(m.userId, "approved", a);
  } else if (action === "entered") {
    if (a.status !== "approved") return NextResponse.json({ error: "Only an approved entry can be marked entered" }, { status: 409 });
    await prisma.marketingAward.update({ where: { id: a.id }, data: { status: "entered", enteredAt: new Date() } });
    await audit(m.userId, "posted", a, "Entered on the organiser's site");
  } else if (action === "result") {
    if (!["entered", "shortlisted"].includes(a.status) || !["shortlisted", "won", "not_won"].includes(outcome)) return NextResponse.json({ error: "Shortlisted, won or not this time? (after it's entered)" }, { status: 400 });
    await prisma.marketingAward.update({ where: { id: a.id }, data: { status: outcome } });
  } else if (action === "skip") {
    if (!["idea", "drafting", "approved"].includes(a.status)) return NextResponse.json({ error: "It's already entered" }, { status: 409 });
    await prisma.marketingAward.update({ where: { id: a.id }, data: { status: "skipped" } });
  } else if (action === "reopen") {
    if (a.status !== "skipped") return NextResponse.json({ error: "Only one we weren't entering can be reopened" }, { status: 409 });
    await prisma.marketingAward.update({ where: { id: a.id }, data: { status: readEntry(a.entry).length ? "drafting" : "idea", approvedById: null, approvedAt: null } });
  } else return NextResponse.json({ error: "What should happen?" }, { status: 400 });
  return NextResponse.json(await reload(a.id));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  await prisma.marketingAward.delete({ where: { id: l.a.id } });
  return NextResponse.json({ ok: true });
}
