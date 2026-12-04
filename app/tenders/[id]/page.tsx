// One tender (build brief): Overview, Go / no-go (stage 1), the buyer's documents and Questions
// (stage 3). Later stages add forms, pricing, the proposal and the submit checklist.
import { serverApi } from "@/lib/serverApi";
import TenderView, { type TenderDetail } from "./TenderView";
import type { BoardData } from "../tenderUi";
import type { BidData } from "./bidTypes";

export const metadata = { title: "Tender · PSG Hub" };

export default async function TenderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }> }) {
  const { id } = await params;
  const { section } = await searchParams;
  const sec = section === "gonogo" || section === "documents" || section === "questions" ? section : "overview";
  const [t, board, bid] = await Promise.all([
    serverApi<TenderDetail>(`/api/tenders/${encodeURIComponent(id)}`), serverApi<BoardData>("/api/tenders"),
    sec === "documents" || sec === "questions" ? serverApi<BidData>(`/api/tenders/${encodeURIComponent(id)}/bid`) : Promise.resolve(null),
  ]);
  if (!t || !("id" in t)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>{"That tender isn't there, or it isn't one of your bids."}</p>;
  return <div className="nl-scope"><TenderView initial={t} staff={board?.staff ?? []} section={sec} bid={bid && "questions" in bid ? bid : null} /></div>;
}
