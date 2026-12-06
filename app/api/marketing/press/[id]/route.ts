// One press release (stage 3d-2). GET: it, with the email as journalists get it, a plain-text copy
// and who it would go to. PUT: change a draft. PATCH { action }: "approve" (the brand's approver;
// the journalists get it one by one within five minutes), "cancel" (stops what's left), "test"
// (sends it to you). DELETE: a draft.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, seesBrand } from "@/lib/marketing";
import { releaseEmail, releaseInput, releaseText } from "@/lib/marketingPressCore";
import { RELEASE_SELECT, recipientsOf, sendPressTest, startSending } from "@/lib/marketingPress";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const r = Number.isInteger(id) ? await prisma.marketingPressRelease.findUnique({ where: { id }, select: RELEASE_SELECT }) : null;
  if (!r || !(await seesBrand(m, r.brandId))) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, r };
}
const reload = async (id: number) => {
  const r = await prisma.marketingPressRelease.findUnique({ where: { id }, select: RELEASE_SELECT });
  return r && { ...r, mediaIds: JSON.parse(r.mediaIds || "[]") };
};

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const to = l.r.status === "draft" ? await recipientsOf(l.r) : [];
  const sends = l.r.status === "draft" ? [] : await prisma.marketingPressSend.findMany({ where: { releaseId: l.r.id }, select: { sentAt: true, error: true, media: { select: { name: true, outlet: true } } } });
  return NextResponse.json({
    ...l.r, mediaIds: JSON.parse(l.r.mediaIds || "[]"),
    html: releaseEmail({ brand: l.r.brand.name, color: l.r.brand.color, headline: l.r.headline, body: l.r.body, embargoUntil: l.r.embargoUntil, contactLine: l.r.contactLine, unsubscribeUrl: "#" }),
    text: releaseText(l.r),
    to: to.map(x => ({ id: x.id, name: x.name, outlet: x.outlet })),
    sends: sends.map(s => ({ name: s.media.name, outlet: s.media.outlet, sentAt: s.sentAt, error: s.error })),
  });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (l.r.status !== "draft") return NextResponse.json({ error: "It's already been approved: it can't be changed" }, { status: 409 });
  const r = releaseInput(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const done = await prisma.marketingPressRelease.updateMany({ where: { id: l.r.id, status: "draft" }, data: { ...r, mediaIds: JSON.stringify(r.mediaIds) } });
  if (!done.count) return NextResponse.json({ error: "It's already been approved: it can't be changed" }, { status: 409 });
  return NextResponse.json(await reload(l.r.id));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const { action } = await req.json().catch(() => ({}));
  if (action === "test") {
    const email = ((await auth())?.user as { email?: string } | undefined)?.email;
    if (!email) return NextResponse.json({ error: "Your account has no email address" }, { status: 400 });
    try { await sendPressTest(l.r.id, email); } catch (e) { return NextResponse.json({ error: `Couldn't send the test: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
    return NextResponse.json({ ok: true, to: email });
  }
  if (action !== "approve" && action !== "cancel") return NextResponse.json({ error: "Approve, stop or send a test?" }, { status: 400 });
  if (!(await approvesBrand(l.m, l.r.brandId))) return NextResponse.json({ error: "Only the brand's approver can do that" }, { status: 403 });
  if (action === "approve") {
    if (l.r.embargoUntil && l.r.embargoUntil.getTime() < Date.now()) return NextResponse.json({ error: "The embargo time has passed: change it or clear it first" }, { status: 409 });
    const s = await startSending(l.r.id, l.m.userId);
    if (!s.ok) return NextResponse.json({ error: s.error }, { status: 409 });
    await prisma.marketingAudit.create({ data: { action: "approved", userId: l.m.userId, brandName: l.r.brand.name, channel: "press", title: l.r.headline.slice(0, 200), detail: `${s.count} journalist${s.count === 1 ? "" : "s"}` } }).catch(() => {});
  } else {
    if (l.r.status !== "sending") return NextResponse.json({ error: "Nothing to stop" }, { status: 409 });
    await prisma.marketingPressRelease.update({ where: { id: l.r.id }, data: { status: "cancelled" } });
    await prisma.marketingAudit.create({ data: { action: "cancelled", userId: l.m.userId, brandName: l.r.brand.name, channel: "press", title: l.r.headline.slice(0, 200) } }).catch(() => {});
  }
  return NextResponse.json(await reload(l.r.id));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (l.r.status !== "draft") return NextResponse.json({ error: "Only a draft can be deleted" }, { status: 409 });
  await prisma.marketingPressRelease.delete({ where: { id: l.r.id } });
  return NextResponse.json({ ok: true });
}
