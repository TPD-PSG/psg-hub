// Storage, stage 2 (9 Dec 2026): a client login's storage bookings (quotes sent and on), each as the
// client sees it, with its id for accepting.
import { NextResponse } from "next/server";
import { clientViewer } from "@/lib/clientPortal";
import { clientStorage } from "@/lib/storageBookingServer";
import { clientItems } from "@/lib/storageItemsServer";
import { clientStorageInvoices } from "@/lib/storageBillingServer";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await clientViewer();
  if ("error" in v) return v.error;
  return NextResponse.json({ me: { name: v.name, company: v.clientName }, bookings: await clientStorage(v.clientId), storage: await clientItems(v.clientId), invoices: await clientStorageInvoices(v.clientId) });
}
