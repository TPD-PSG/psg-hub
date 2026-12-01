// Admin → Hub Settings → WhatsApp (1 Dec 2026). GET: set up or not, this month's count and limit,
// recent failures, and which notifications go by WhatsApp. PATCH { kinds, cap } saves the choices.
// POST sends the admin a test message (needs their own number and opt-in on My Profile).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { NOTIFY_KINDS, isNotifyKind } from "@/lib/notifyKinds";
import { whatsappStatus, whatsappFor, whatsappConfigured } from "@/lib/whatsapp";

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Only admins set up WhatsApp" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

const view = async () => ({ ...(await whatsappStatus()), catalogue: NOTIFY_KINDS });

export async function GET() {
  const a = await admin();
  if ("error" in a) return a.error;
  return NextResponse.json(await view());
}

export async function PATCH(req: Request) {
  const a = await admin();
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  if ("kinds" in b) {
    if (!Array.isArray(b.kinds) || !b.kinds.every(isNotifyKind)) return NextResponse.json({ error: "Unknown notification" }, { status: 400 });
    const value = JSON.stringify([...new Set(b.kinds)]);
    await prisma.setting.upsert({ where: { key: "whatsapp_kinds" }, create: { key: "whatsapp_kinds", value }, update: { value } });
  }
  if ("cap" in b) {
    const cap = Number(b.cap);
    if (!Number.isInteger(cap) || cap < 0 || cap > 100000) return NextResponse.json({ error: "The monthly limit must be a whole number from 0 to 100,000" }, { status: 400 });
    await prisma.setting.upsert({ where: { key: "whatsapp_monthly_cap" }, create: { key: "whatsapp_monthly_cap", value: String(cap) }, update: { value: String(cap) } });
  }
  return NextResponse.json(await view());
}

export async function POST() {
  const a = await admin();
  if ("error" in a) return a.error;
  if (!whatsappConfigured()) return NextResponse.json({ error: "WhatsApp isn't set up on the server yet (see the steps below)." }, { status: 409 });
  const me = await prisma.user.findUnique({ where: { id: a.userId }, select: { mobile: true, whatsappOptIn: true } });
  if (!me?.mobile || !me.whatsappOptIn) return NextResponse.json({ error: "Add your mobile number and switch on WhatsApp messages on My Profile first." }, { status: 400 });
  const sent = await whatsappFor([a.userId], { kind: "test", title: "Test from the PSG Hub", body: "WhatsApp messages are working", link: "/admin/settings" }, { force: true });
  if (!sent) return NextResponse.json({ error: "It didn't send. Check the failures below, and that the template is approved in Meta." }, { status: 502 });
  return NextResponse.json({ ok: true, ...(await view()) });
}
