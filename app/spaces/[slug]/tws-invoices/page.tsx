// Replacing TeamTrack, TWS stage part d (7 Dec 2026): freelancer invoices to TWS
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import TwsInvoicesView, { type Data } from "./TwsInvoicesView";

export default async function TwsInvoices({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug);
  const data = await serverApi<Data & { error?: string }>(`/api/spaces/${slug}/tws-invoices`);
  if (!data || !("invoices" in data)) notFound();
  return <TwsInvoicesView initial={data} />;
}
