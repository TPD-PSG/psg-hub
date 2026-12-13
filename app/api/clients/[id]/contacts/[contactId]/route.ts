// Change or remove a client's contact (PSG staff). Ticking billing makes them the billing contact and unticks
// anyone else (13 Dec 2026).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { contactData } from "@/lib/clients";

type Ctx = { params: Promise<{ id: string; contactId: string }> };
async function staff() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  return role === "admin" || role === "member";
}

export async function PUT(req: Request, { params }: Ctx) {
  if (!(await staff())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id, contactId } = await params;
  const clientId = parseInt(id), cid = parseInt(contactId);
  if (!(await prisma.contact.count({ where: { id: cid, clientId } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = contactData(await req.json().catch(() => ({})), true);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const [, contact] = await prisma.$transaction([
    prisma.contact.updateMany({ where: { clientId, billing: true, id: r.data.billing === true ? { not: cid } : -1 }, data: { billing: false } }),
    prisma.contact.update({ where: { id: cid }, data: r.data }),
  ]);
  return NextResponse.json(contact);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  if (!(await staff())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id, contactId } = await params;
  const { count } = await prisma.contact.deleteMany({ where: { id: parseInt(contactId), clientId: parseInt(id) } });
  return count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
