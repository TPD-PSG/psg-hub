// One newsletter (Marketing stage 3a). GET: it, with the email as it will look. PUT: change it (a
// draft, or an approved one not yet sending, which goes back to draft). PATCH { action }: "approve"
// (the brand's approver; it goes out within five minutes), "cancel" (stops what's left), "test"
// (sends it to you). DELETE: a draft.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, seesBrand } from "@/lib/marketing";
import { newsletterEmail, newsletterInput, reasonLine } from "@/lib/marketingEmailCore";
import { NEWSLETTER_SELECT, recipientsFor, sendTest } from "@/lib/marketingEmail";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const n = Number.isInteger(id) ? await prisma.marketingNewsletter.findUnique({ where: { id }, select: NEWSLETTER_SELECT }) : null;
  if (!n || !(await seesBrand(m, n.brandId))) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, n };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const html = newsletterEmail({ brand: l.n.brand.name, color: l.n.brand.color, subject: l.n.subject, body: l.n.body, unsubscribeUrl: "#", reason: reasonLine("hub", l.n.brand.name) });
  return NextResponse.json({ ...l.n, html });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (!["draft", "approved"].includes(l.n.status)) return NextResponse.json({ error: "It's already gone out: it can't be changed" }, { status: 409 });
  const r = newsletterInput(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  // Changed after approval: back to draft, to be approved again (and it doesn't go out meanwhile)
  const n = await prisma.marketingNewsletter.update({ where: { id: l.n.id, status: { in: ["draft", "approved"] } }, data: { ...r, status: "draft", approvedById: null, approvedAt: null }, select: NEWSLETTER_SELECT }).catch(() => null);
  if (!n) return NextResponse.json({ error: "It started sending: it can't be changed" }, { status: 409 });
  return NextResponse.json(n);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const { action } = await req.json().catch(() => ({}));
  if (action === "test") {
    const email = ((await auth())?.user as { email?: string } | undefined)?.email;
    if (!email) return NextResponse.json({ error: "Your account has no email address" }, { status: 400 });
    try { await sendTest(l.n.id, email); } catch (e) { return NextResponse.json({ error: `Couldn't send the test: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
    return NextResponse.json({ ok: true, to: email });
  }
  if (action !== "approve" && action !== "cancel") return NextResponse.json({ error: "Approve, cancel or send a test?" }, { status: 400 });
  if (!(await approvesBrand(l.m, l.n.brandId))) return NextResponse.json({ error: "Only the brand's approver can do that" }, { status: 403 });
  if (action === "approve") {
    if (l.n.status !== "draft") return NextResponse.json({ error: "Only a draft can be approved" }, { status: 409 });
    if (!(await recipientsFor(l.n.brandId)).length) return NextResponse.json({ error: "Nobody is on this brand's list yet" }, { status: 409 });
    await prisma.marketingNewsletter.update({ where: { id: l.n.id }, data: { status: "approved", approvedById: l.m.userId, approvedAt: new Date() } });
    await prisma.marketingAudit.create({ data: { action: "approved", userId: l.m.userId, brandName: l.n.brand.name, channel: "email", title: l.n.subject } }).catch(() => {});
  } else {
    if (!["approved", "sending"].includes(l.n.status)) return NextResponse.json({ error: "Nothing to cancel" }, { status: 409 });
    await prisma.marketingNewsletter.update({ where: { id: l.n.id }, data: { status: "cancelled" } });
    await prisma.marketingAudit.create({ data: { action: "cancelled", userId: l.m.userId, brandName: l.n.brand.name, channel: "email", title: l.n.subject } }).catch(() => {});
  }
  return NextResponse.json(await prisma.marketingNewsletter.findUnique({ where: { id: l.n.id }, select: NEWSLETTER_SELECT }));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (l.n.status !== "draft") return NextResponse.json({ error: "Only a draft can be deleted" }, { status: 409 });
  await prisma.marketingNewsletter.delete({ where: { id: l.n.id } });
  return NextResponse.json({ ok: true });
}
