// One ad (Marketing stage 2f). PUT: change a draft (or a failed one, which goes back to draft).
// PATCH { action }: "approve" (the brand's approver; then it's made in Google Ads), "pause", "resume",
// "end" (approvers), "retry" (a failed or waiting approved ad, approvers). DELETE: a draft.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, seesBrand } from "@/lib/marketing";
import { adInput } from "@/lib/marketingAdsCore";
import { AD_SELECT, adData, adOut, changeAd, makeAd } from "@/lib/marketingAds";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const ad = Number.isInteger(id) ? await prisma.marketingAd.findUnique({ where: { id }, select: { id: true, brandId: true, status: true } }) : null;
  if (!ad || !(await seesBrand(m, ad.brandId))) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, ad };
}
const fresh = async (id: number) => adOut((await prisma.marketingAd.findUnique({ where: { id }, select: AD_SELECT }))!);

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (!["draft", "failed"].includes(l.ad.status)) return NextResponse.json({ error: "Only a draft can be changed: end this ad and draft a new one" }, { status: 409 });
  const r = adInput(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (r.ad.campaignId && !(await prisma.marketingCampaign.findUnique({ where: { id: r.ad.campaignId }, select: { id: true } }))) r.ad.campaignId = null;
  await prisma.marketingAd.update({ where: { id: l.ad.id }, data: { ...adData(r.ad), status: "draft", lastError: null } });
  return NextResponse.json(await fresh(l.ad.id));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const { action } = await req.json().catch(() => ({}));
  if (!["approve", "pause", "resume", "end", "retry"].includes(action)) return NextResponse.json({ error: "Approve, pause, restart, end or try again?" }, { status: 400 });
  if (!(await approvesBrand(l.m, l.ad.brandId))) return NextResponse.json({ error: "Only the brand's approver can do that" }, { status: 403 });
  if (action === "approve" || action === "retry") {
    if (action === "approve" && l.ad.status !== "draft") return NextResponse.json({ error: "Only a draft can be approved" }, { status: 409 });
    if (action === "retry" && !["failed", "approved"].includes(l.ad.status)) return NextResponse.json({ error: "Nothing to try again" }, { status: 409 });
    await prisma.marketingAd.update({ where: { id: l.ad.id }, data: { status: "approved", approvedById: l.m.userId, approvedAt: new Date(), lastError: null } });
    if (action === "approve") await prisma.marketingAudit.create({ data: { action: "approved", userId: l.m.userId, channel: "google_ads", title: `Ad ${l.ad.id}` } }).catch(() => {});
    const made = await makeAd(l.ad.id);
    return NextResponse.json({ ...(await fresh(l.ad.id)), note: made.ok ? null : made.error });
  }
  const r = await changeAd(l.ad.id, action, l.m.userId);
  if (r.error) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(await fresh(l.ad.id));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (!["draft", "failed"].includes(l.ad.status)) return NextResponse.json({ error: "Only a draft can be deleted: end a live ad instead" }, { status: 409 });
  await prisma.marketingAd.delete({ where: { id: l.ad.id } });
  return NextResponse.json({ ok: true });
}
