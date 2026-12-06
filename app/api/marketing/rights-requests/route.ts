// Ask a production's client to sign off its photos (6 Dec 2026). GET ?productionId= drafts the
// email; POST { productionId, toEmail, toName, subject, body } sends the checked email and logs it.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { marketingUser, productionWhere } from "@/lib/marketing";
import { requestEmail } from "@/lib/marketingAssets";
import { EMAIL_RE, productionContacts, sendRightsEmail } from "@/lib/marketingRights";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const id = Number(req.nextUrl.searchParams.get("productionId"));
  const p = Number.isInteger(id) && id > 0 ? await prisma.production.findFirst({ where: { id, ...productionWhere(m) }, select: { id: true, name: true } }) : null;
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [contacts, photos, me] = await Promise.all([
    productionContacts(p.id),
    prisma.marketingAsset.count({ where: { productionId: p.id, rights: "awaiting_client" } }),
    prisma.user.findUnique({ where: { id: m.userId }, select: { name: true } }),
  ]);
  const to = contacts[0] ?? null;
  return NextResponse.json({ toEmail: to?.email ?? "", toName: to?.name ?? "", contacts, ...requestEmail(p.name, to?.name ?? null, photos, me?.name ?? "PSG") });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = Number(b.productionId);
  const p = Number.isInteger(id) && id > 0 ? await prisma.production.findFirst({ where: { id, ...productionWhere(m) }, select: { id: true, marketingSignedOffAt: true } }) : null;
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.marketingSignedOffAt) return NextResponse.json({ error: "It's already signed off" }, { status: 409 });
  const toEmail = typeof b.toEmail === "string" ? b.toEmail.trim() : "";
  if (!EMAIL_RE.test(toEmail)) return NextResponse.json({ error: "Give a real email address" }, { status: 400 });
  const subject = typeof b.subject === "string" ? b.subject.trim().slice(0, 200) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 10000) : "";
  if (!subject || !body) return NextResponse.json({ error: "The email needs a subject and a message" }, { status: 400 });
  const replyTo = ((await auth())?.user as { email?: string } | undefined)?.email ?? null;
  if (!(await sendRightsEmail(toEmail, subject, body, replyTo))) return NextResponse.json({ error: "The email couldn't be sent, so nothing was logged. Try again later." }, { status: 502 });
  const r = await prisma.marketingRightsRequest.create({ data: { productionId: p.id, toEmail, toName: typeof b.toName === "string" ? b.toName.trim().slice(0, 120) || null : null, sentById: m.userId } });
  return NextResponse.json(r, { status: 201 });
}
