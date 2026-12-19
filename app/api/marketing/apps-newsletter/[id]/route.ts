// One PSG Apps newsletter issue (mailing list stage 6). PUT { subject, intro, parts }: change it (a draft, or an
// approved one not yet sending, which goes back to draft). PATCH { action }: "approve" (the app brands' approver; it
// goes out within five minutes, Toby 19 Dec: no fixed send day), "cancel" (stops what's left), "test" (every app's
// part, to you). DELETE: a draft.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { appBrands, appsApprovers, appsRecipients, appsSender, APPS_SENDER_ENV, appsUser, issueView, sendAppsTest } from "@/lib/appsNewsletter";
import { issueInput, partsOf } from "@/lib/appsNewsletterCore";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await appsUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const n = Number.isInteger(id) ? await prisma.marketingAppsIssue.findUnique({ where: { id } }) : null;
  if (!n) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, n };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (!["draft", "approved"].includes(l.n.status)) return NextResponse.json({ error: "It's already gone out: it can't be changed" }, { status: 409 });
  const r = issueInput(await req.json().catch(() => ({})), (await appBrands()).map(b => b.id));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const n = await prisma.marketingAppsIssue.update({ where: { id: l.n.id, status: { in: ["draft", "approved"] } }, data: { subject: r.subject, intro: r.intro, parts: JSON.stringify(r.parts), status: "draft", approvedById: null, approvedAt: null } }).catch(() => null);
  if (!n) return NextResponse.json({ error: "It started sending: it can't be changed" }, { status: 409 });
  return NextResponse.json(await issueView(n));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const { action } = await req.json().catch(() => ({}));
  if (action === "test") {
    const email = ((await auth())?.user as { email?: string } | undefined)?.email;
    if (!email) return NextResponse.json({ error: "Your account has no email address" }, { status: 400 });
    try { await sendAppsTest(l.n.id, email); } catch (e) { return NextResponse.json({ error: `Couldn't send the test: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
    return NextResponse.json({ ok: true, to: email });
  }
  if (action !== "approve" && action !== "cancel") return NextResponse.json({ error: "Approve, cancel or send a test?" }, { status: 400 });
  if (!(await appsApprovers()).includes(l.m.userId)) return NextResponse.json({ error: "Only the app brands' approver can do that" }, { status: 403 });
  if (action === "approve") {
    if (l.n.status !== "draft") return NextResponse.json({ error: "Only a draft can be approved" }, { status: 409 });
    if (!appsSender()) return NextResponse.json({ error: `The news@ mailbox isn't set up in the Hub yet (${APPS_SENDER_ENV}), so it can't go out` }, { status: 409 });
    if (!(await appsRecipients(partsOf(l.n.parts))).length) return NextResponse.json({ error: "Nobody is on the list for these apps yet" }, { status: 409 });
    await prisma.marketingAppsIssue.update({ where: { id: l.n.id }, data: { status: "approved", approvedById: l.m.userId, approvedAt: new Date() } });
    await prisma.marketingAudit.create({ data: { action: "approved", userId: l.m.userId, brandName: "PSG Apps", channel: "email", title: l.n.subject } }).catch(() => {});
  } else {
    if (!["approved", "sending"].includes(l.n.status)) return NextResponse.json({ error: "Nothing to cancel" }, { status: 409 });
    await prisma.marketingAppsIssue.update({ where: { id: l.n.id }, data: { status: "cancelled" } });
    await prisma.marketingAudit.create({ data: { action: "cancelled", userId: l.m.userId, brandName: "PSG Apps", channel: "email", title: l.n.subject } }).catch(() => {});
  }
  return NextResponse.json(await issueView((await prisma.marketingAppsIssue.findUnique({ where: { id: l.n.id } }))!));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (l.n.status !== "draft") return NextResponse.json({ error: "Only a draft can be deleted" }, { status: 409 });
  await prisma.marketingAppsIssue.delete({ where: { id: l.n.id } });
  return NextResponse.json({ ok: true });
}
