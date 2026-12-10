// Group H&S stage 6 (board 7): report a near miss, an accident, a hazard or damaged kit, from a phone.
import { serverApi } from "@/lib/serverApi";
import type { MyHs } from "@/lib/hsIncidents";
import ReportView from "./ReportView";

export const metadata = { title: "Report something · Health & Safety · PSG Hub" };

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const data = await serverApi<MyHs>("/api/hs/me");
  if (!data || !("companies" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Reporting here is for Hub staff. Crew report from their show in the crew app, or the QR code on site.</p>;
  return <div className="max-w-xl mx-auto"><ReportView data={data} kind={kind && /^[a-z_]{3,30}$/.test(kind) ? kind : ""} /></div>;
}
