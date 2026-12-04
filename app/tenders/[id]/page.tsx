// One tender (build brief, stage 1): Overview, and Go / no-go. Later stages add the buyer's
// documents, questions, forms, pricing, the proposal and the submit checklist.
import { serverApi } from "@/lib/serverApi";
import TenderView, { type TenderDetail } from "./TenderView";
import type { BoardData } from "../tenderUi";

export const metadata = { title: "Tender · PSG Hub" };

export default async function TenderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }> }) {
  const { id } = await params;
  const { section } = await searchParams;
  const [t, board] = await Promise.all([serverApi<TenderDetail>(`/api/tenders/${encodeURIComponent(id)}`), serverApi<BoardData>("/api/tenders")]);
  if (!t || !("id" in t)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>{"That tender isn't there, or it isn't one of your bids."}</p>;
  return <div className="nl-scope"><TenderView initial={t} staff={board?.staff ?? []} section={section === "gonogo" ? "gonogo" : "overview"} /></div>;
}
