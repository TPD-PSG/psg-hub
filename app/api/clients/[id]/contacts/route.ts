// Add a contact to a client (PSG staff). Email may hold several addresses; ticking billing makes them the
// client's billing contact (13 Dec 2026), and untick anyone who was.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { contactData } from "@/lib/clients";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const clientId = parseInt((await params).id);
  if (!(await prisma.client.count({ where: { id: clientId } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = contactData(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const [, contact] = await prisma.$transaction([
    prisma.contact.updateMany({ where: { clientId, billing: true, ...(r.data.billing ? {} : { id: -1 }) }, data: { billing: false } }),
    prisma.contact.create({ data: { clientId, ...(r.data as { name: string }) } }),
  ]);
  return NextResponse.json(contact, { status: 201 });
}
