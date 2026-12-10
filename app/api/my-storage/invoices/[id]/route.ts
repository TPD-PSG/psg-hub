// Storage, stage 6 (10 Dec 2026): what a client's storage invoice PDF prints, for that client's login only.
import { NextRequest, NextResponse } from "next/server";
import { clientViewer } from "@/lib/clientPortal";
import { invoiceForPdf } from "@/lib/salesInvoices";
import { clientOwnsStorageInvoice } from "@/lib/storageBillingServer";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await clientViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || !(await clientOwnsStorageInvoice(v.clientId, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const d = await invoiceForPdf(id);
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(d);
}
