// One sign-off request: GET drafts a reminder; POST { subject, body } sends it; PUT { outcome:
// "declined" } records that the client said no (its waiting photos become "not for use").
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { marketingUser, productionWhere, type MarketingUser } from "@/lib/marketing";
import { sendRightsEmail } from "@/lib/marketingRights";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ requestId: string }> };

async function find(ctx: Ctx, m: MarketingUser) {
  const id = Number((await ctx.params).requestId);
  return Number.isInteger(id) ? prisma.marketingRightsRequest.findFirst({ where: { id, production: productionWhere(m) }, include: { production: { select: { id: true, name: true } } } }) : null;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const r = await find(ctx, m);
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const me = await prisma.user.findUnique({ where: { id: m.userId }, select: { name: true } });
  const sent = r.lastSentAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Europe/London" });
  return NextResponse.json({
    toEmail: r.toEmail,
    subject: `Reminder: using photos of ${r.production.name} in PSG's marketing`,
    body: `Hi ${r.toName?.split(" ")[0] || "there"},\n\nJust following up on my email of ${sent} about sharing photos of our work on ${r.production.name}. Could you let us know if that's OK, or if there's anything you'd rather we didn't use?\n\nThanks,\n${me?.name ?? "PSG"}\nProduction Solutions Group`,
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const r = await find(ctx, m);
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (r.outcome !== "waiting") return NextResponse.json({ error: "This request is closed" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const subject = typeof b.subject === "string" ? b.subject.trim().slice(0, 200) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 10000) : "";
  if (!subject || !body) return NextResponse.json({ error: "The email needs a subject and a message" }, { status: 400 });
  const replyTo = ((await auth())?.user as { email?: string } | undefined)?.email ?? null;
  if (!(await sendRightsEmail(r.toEmail, subject, body, replyTo))) return NextResponse.json({ error: "The reminder couldn't be sent, so nothing was logged. Try again later." }, { status: 502 });
  const u = await prisma.marketingRightsRequest.update({ where: { id: r.id }, data: { lastSentAt: new Date(), reminders: { increment: 1 } } });
  return NextResponse.json(u);
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const r = await find(ctx, m);
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { outcome?: unknown };
  if (b.outcome !== "declined") return NextResponse.json({ error: "Tick the production's Marketing sign-off to record a yes" }, { status: 400 });
  await prisma.$transaction([
    prisma.marketingRightsRequest.update({ where: { id: r.id }, data: { outcome: "declined" } }),
    prisma.marketingAsset.updateMany({ where: { productionId: r.productionId, rights: "awaiting_client" }, data: { rights: "not_for_use", rightsNote: "Client declined" } }),
  ]);
  return NextResponse.json({ ok: true });
}
