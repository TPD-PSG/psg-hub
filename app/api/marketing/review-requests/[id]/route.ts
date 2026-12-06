// One review request (Marketing stage 3c). GET: the email as it will look. PUT { subject, body }:
// change the words (before it's sent). PATCH { action }: "send" (the brand's approver), "skip" (not
// this time), "reopen" (one skipped by hand).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, seesBrand } from "@/lib/marketing";
import { requestEmail, requestInput } from "@/lib/marketingReviewRequestCore";
import { reviewLinkFor, sendRequest } from "@/lib/marketingReviewRequests";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const r = Number.isInteger(id) ? await prisma.marketingReviewRequest.findUnique({ where: { id }, include: { brand: { select: { name: true, color: true, reviewLink: true, gbpReviewUrl: true, accountsFrom: { select: { reviewLink: true, gbpReviewUrl: true } } } } } }) : null;
  if (!r || !(await seesBrand(m, r.brandId))) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, r };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  return NextResponse.json({ subject: l.r.subject, html: requestEmail({ brand: l.r.brand.name, color: l.r.brand.color, body: l.r.body, reviewUrl: reviewLinkFor(l.r.brand) ?? "#" }) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (!["draft", "failed"].includes(l.r.status)) return NextResponse.json({ error: "It can only be changed before it's sent" }, { status: 409 });
  const x = requestInput(await req.json().catch(() => ({})));
  if ("error" in x) return NextResponse.json({ error: x.error }, { status: 400 });
  return NextResponse.json(await prisma.marketingReviewRequest.update({ where: { id: l.r.id }, data: x }));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const { action } = await req.json().catch(() => ({}));
  if (action === "send") {
    if (!(await approvesBrand(l.m, l.r.brandId))) return NextResponse.json({ error: "Only the brand's approver can send it" }, { status: 403 });
    const s = await sendRequest(l.r.id, l.m.userId);
    if (!s.ok) return NextResponse.json({ error: s.error }, { status: 409 });
  } else if (action === "skip") {
    if (!["draft", "failed"].includes(l.r.status)) return NextResponse.json({ error: "Only one waiting to go can be skipped" }, { status: 409 });
    await prisma.marketingReviewRequest.update({ where: { id: l.r.id }, data: { status: "skipped", reason: "Not sent, by choice" } });
  } else if (action === "reopen") {
    if (l.r.status !== "skipped" || !l.r.email) return NextResponse.json({ error: "Only a skipped request with an email address can be reopened" }, { status: 409 });
    await prisma.marketingReviewRequest.update({ where: { id: l.r.id }, data: { status: "draft", reason: null } });
  } else return NextResponse.json({ error: "Send, skip or reopen?" }, { status: 400 });
  return NextResponse.json(await prisma.marketingReviewRequest.findUnique({ where: { id: l.r.id } }));
}
