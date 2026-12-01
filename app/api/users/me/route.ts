import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { waNumber } from "@/lib/whatsappRules";
import { whatsappConfigured } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

const SELECT = { id: true, name: true, email: true, avatarUrl: true, mobile: true, whatsappOptIn: true } as const;

async function me() {
  const session = await auth();
  return session ? Number((session.user as { id?: string }).id) : null;
}

export async function GET() {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await prisma.user.findUnique({ where: { id }, select: SELECT });
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...user, whatsappAvailable: whatsappConfigured() });
}

/** Your mobile number and whether the Hub may message you on WhatsApp (1 Dec 2026). */
export async function PATCH(req: Request) {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const data: { mobile?: string | null; whatsappOptIn?: boolean } = {};
  if ("mobile" in b) {
    const raw = typeof b.mobile === "string" ? b.mobile.trim() : "";
    if (raw && !waNumber(raw)) return NextResponse.json({ error: "That doesn't look like a mobile number. Use 07… for a UK number, or +country code for elsewhere." }, { status: 400 });
    data.mobile = raw ? raw.slice(0, 30) : null;
  }
  if ("whatsappOptIn" in b) data.whatsappOptIn = b.whatsappOptIn === true;
  const current = await prisma.user.findUnique({ where: { id }, select: { mobile: true } });
  const mobile = "mobile" in data ? data.mobile : current?.mobile;
  if (data.whatsappOptIn && !mobile) return NextResponse.json({ error: "Add your mobile number first." }, { status: 400 });
  if (!mobile) data.whatsappOptIn = false; // no number, no messages
  const user = await prisma.user.update({ where: { id }, data, select: SELECT });
  return NextResponse.json({ ...user, whatsappAvailable: whatsappConfigured() });
}
