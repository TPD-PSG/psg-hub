// Finance (6 Dec 2026): link every unlinked invoice with a typed name to a client or supplier, or
// add that name as a new one first. POST { type, party, id } or { type, party, create: true, termsDays? }
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { normName, termsOf } from "@/lib/invoiceParties";

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const type = b.type === "purchase" ? "purchase" : b.type === "sales" ? "sales" : null;
  const party = typeof b.party === "string" ? b.party.trim() : "";
  if (!type || !party) return NextResponse.json({ error: "Say which name to link" }, { status: 400 });

  let id = Number(b.id);
  if (b.create === true) {
    const terms = termsOf(b.termsDays) ?? null;
    id = type === "sales"
      ? (await prisma.client.create({ data: { name: party.slice(0, 200), type: "other", paymentTermsDays: terms } })).id
      : (await prisma.supplier.create({ data: { name: party.slice(0, 200), paymentTermsDays: terms } })).id;
  } else {
    const ok = Number.isInteger(id) && id > 0 && (type === "sales"
      ? await prisma.client.count({ where: { id } })
      : await prisma.supplier.count({ where: { id } }));
    if (!ok) return NextResponse.json({ error: `Pick the ${type === "sales" ? "client" : "supplier"} it is` }, { status: 400 });
  }

  const key = normName(party);
  const loose = await prisma.companyInvoice.findMany({ where: type === "sales" ? { type, clientId: null } : { type, supplierId: null }, select: { id: true, party: true } });
  const ids = loose.filter(i => normName(i.party) === key).map(i => i.id);
  if (ids.length) await prisma.companyInvoice.updateMany({ where: { id: { in: ids } }, data: type === "sales" ? { clientId: id } : { supplierId: id } });
  if (ids.length) await logInvoice(ids, "linked", who.userId, { detail: `Linked to the ${type === "sales" ? "client" : "supplier"} record "${party}"` });
  return NextResponse.json({ linked: ids.length, id });
}
