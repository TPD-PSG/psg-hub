import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";
import { clientData, sameParty } from "@/lib/clients";
import { shapeOpportunity, OPPORTUNITY_INCLUDE } from "@/lib/opportunities";
import { clientExtras } from "@/lib/clientPage";

// Everything about one client: contacts, deals, productions, and (with finance access) sales
// invoices matched by name. PM fees only for PSG staff.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as { role?: string; permissions?: string | null };
  const role = user.role ?? "member";
  const staff = role === "admin" || role === "member";
  // PSG staff only (13 Dec 2026, round 5 audit): client and freelancer logins don't see clients' records
  if (!staff) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = parseInt((await params).id);
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      contacts: { orderBy: { name: "asc" } },
      targetOwner: { select: { id: true, name: true } },
      opportunities: { include: OPPORTUNITY_INCLUDE, orderBy: { updatedAt: "desc" } },
      productions: {
        select: { id: true, name: true, status: true, startDate: true, endDate: true, archived: true, pmFee: staff, entity: { select: { name: true } } },
        orderBy: { startDate: "desc" },
      },
    },
  });
  if (!client) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let invoices = null;
  const finance = canAccess(parsePerms(user.permissions), "finance", role);
  if (finance) {
    // Linked to this client, or (not linked yet) under its name
    const sales = await prisma.companyInvoice.findMany({ where: { type: "sales", status: { not: "void" }, OR: [{ clientId: client.id }, { clientId: null }] }, orderBy: { issueDate: "desc" }, omit: { fileData: true, fileKey: true } });
    invoices = sales.filter(i => i.clientId === client.id || sameParty(i.party, [client.name, client.billingName]));
  }
  // Stage 2 (13 Dec 2026): quotes, jobs, notes, files, activity; money summary for Finance
  const extras = await clientExtras(client.id, finance);
  return NextResponse.json({ ...client, opportunities: client.opportunities.map(shapeOpportunity), invoices, ...extras });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const client = await prisma.client.update({
    where: { id: parseInt(id) },
    data: clientData(await req.json()),
    include: { contacts: true, targetOwner: { select: { id: true, name: true } } },
  }).catch(() => null);
  if (!client) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(client);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  await prisma.client.delete({ where: { id: parseInt(id) } });
  return NextResponse.json({ ok: true });
}
