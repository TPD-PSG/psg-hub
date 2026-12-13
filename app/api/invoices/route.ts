import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { limitWhere } from "@/lib/financeScope";
import { bodyInGbp, currencyOf } from "@/lib/currencyCore";
import { NextRequest, NextResponse } from "next/server";
import { bookOfEntity, checkInvoiceCodes, supplierNominal } from "@/lib/nominalCodes";
import { missing } from "@/lib/required";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { money, toDate } from "@/lib/parse";
import { dueFrom, resolveParty } from "@/lib/invoiceParties";
import { cleanLines } from "@/lib/salesInvoiceCore";
import { saveLines } from "@/lib/salesInvoices";
import { canPayAlone } from "@/lib/approvalLimits";
import { askForApproval } from "@/lib/purchaseApproval";
const entityOf = (v: unknown) => (v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);

export async function GET() {
  const fin = await requireFinanceStaff(); // Finance only, checked here as well as at the door (6 Dec 2026)
  if ("error" in fin) return fin.error;
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const invoices = await prisma.companyInvoice.findMany({ where: limitWhere(fin.limit), orderBy: { dueDate: "asc" }, omit: { fileData: true, fileKey: true } });
  return NextResponse.json(invoices);
}

export async function POST(req: NextRequest) {
  const fin = await requireFinanceEditor(); // Finance only, checked here as well as at the door (6 Dec 2026)
  if ("error" in fin) return fin.error;
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const raw = await req.json().catch(() => ({}));
  // Another currency (13 Dec 2026): sales only; prices typed in it are turned into pounds
  const cur = currencyOf(raw.type === "sales" ? raw : {});
  if ("error" in cur) return NextResponse.json({ error: cur.error }, { status: 400 });
  const body = bodyInGbp(raw, cur);
  // Who it's with: a typed name, or a picked client/supplier
  const picked = body.type === "sales" ? body.clientId : body.supplierId;
  const bad = missing(body, picked ? { type: "Say whether it's a sales or purchase invoice", description: "Add a description" } : { type: "Say whether it's a sales or purchase invoice", party: "Who's the invoice with?", description: "Add a description" });
  if (bad) return bad;
  if (body.type !== "sales" && body.type !== "purchase") return NextResponse.json({ error: "Say whether it's a sales or purchase invoice" }, { status: 400 });
  // Company limits (13 Dec 2026): only for a company they can see
  if (fin.limit !== null) { const e = entityOf(body.entityId); if (e == null || !fin.limit.includes(e)) return NextResponse.json({ error: "Pick one of your companies" }, { status: 403 }); }
  // Who it's with: the picked client or supplier, or a typed name that matches one (6 Dec 2026)
  const who = await resolveParty(body.type, body.party, body.type === "sales" ? body.clientId : body.supplierId);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: 400 });
  // Lines (6 Dec 2026): when there are any, net and VAT come from them
  const lines = cleanLines(body.lines);
  if ("error" in lines) return NextResponse.json({ error: lines.error }, { status: 400 });
  // Sage nominal codes (7 Dec 2026). A purchase invoice with none takes its supplier's.
  // TWS is its own Sage company (13 Dec 2026): codes come from the invoice's company's list
  const book = await bookOfEntity(entityOf(body.entityId) ?? null);
  const codes = await checkInvoiceCodes(body, lines, [], book);
  if ("error" in codes) return NextResponse.json({ error: codes.error }, { status: 400 });
  const nominalCode = codes.code ?? (body.type === "purchase" ? await supplierNominal(who.supplierId, book) : null);
  const issueDate = toDate(body.issueDate) ?? null;
  const me = Number((session.user as { id?: string }).id);
  const typedAlone = body.type === "purchase" && await canPayAlone({ id: me, role: (session.user as { role?: string }).role ?? "" });
  const created = await prisma.companyInvoice.create({
    data: {
      type: body.type,
      reference: body.reference || null,
      description: body.description,
      party: who.party || body.party,
      clientId: who.clientId,
      supplierId: who.supplierId,
      production: body.production || null,
      nominalCode,
      netAmount: (money(body.netAmount) ?? 0),
      vatAmount: (money(body.vatAmount) ?? 0),
      issueDate,
      // No due date given: the issue date plus their payment terms
      dueDate: toDate(body.dueDate) ?? dueFrom(issueDate, who.termsDays, body.type),
      status: body.status || "draft",
      notes: body.notes || null,
      entityId: entityOf(body.entityId) ?? null,
      currency: cur.currency, exchangeRate: cur.exchangeRate,
      paidAt: body.status === "paid" ? new Date() : null,
      // A purchase invoice Finance types in: approved by them only if they can pay alone; anyone else's
      // waits for someone else whose approval limit covers it (13 Dec 2026)
      ...(body.type === "purchase" ? (typedAlone
        ? { approval: "approved", approvedById: me || null, approvedAt: new Date(), typedById: me || null, forWhat: "Typed in by Finance" }
        : { approval: "waiting", typedById: me || null, approvalAskedAt: new Date(), forWhat: "Typed in by Finance" }) : {}),
    },
  });
  const invoice = (await saveLines(created.id, lines)) ?? created;
  if (created.approval === "waiting") await askForApproval(created.id).catch(() => {});
  await logInvoice(created.id, "created", Number((session.user as { id?: string }).id) || null, { detail: created.type === "purchase" ? "Typed in by Finance" : "Draft started" });
  // Added as already paid: it's paid in full
  if (invoice.status === "paid") return NextResponse.json(await prisma.companyInvoice.update({ where: { id: invoice.id }, data: { paidAmount: Math.round((invoice.netAmount + invoice.vatAmount) * 100) / 100 } }));
  return NextResponse.json(invoice);
}
