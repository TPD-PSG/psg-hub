// One tender (build brief): Overview, Go / no-go (stage 1), the buyer's documents and Questions
// (stage 3), Forms (stage 4), Proposal (stage 5), Result (stage 6). The submit checklist comes later.
import { serverApi } from "@/lib/serverApi";
import TenderView, { type TenderDetail } from "./TenderView";
import type { BoardData } from "../tenderUi";
import type { BidData } from "./bidTypes";
import type { FormsData } from "./BidForms";
import type { ProposalData } from "./BidProposal";
import type { ResultData } from "./BidResult";

export const metadata = { title: "Tender · PSG Hub" };

export default async function TenderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }> }) {
  const { id } = await params;
  const { section } = await searchParams;
  const sec = section === "gonogo" || section === "documents" || section === "questions" || section === "forms" || section === "proposal" || section === "result" ? section : "overview";
  const [t, board, bid, forms, proposal, result] = await Promise.all([
    serverApi<TenderDetail>(`/api/tenders/${encodeURIComponent(id)}`), serverApi<BoardData>("/api/tenders"),
    sec === "documents" || sec === "questions" ? serverApi<BidData>(`/api/tenders/${encodeURIComponent(id)}/bid`) : Promise.resolve(null),
    sec === "forms" ? serverApi<FormsData>(`/api/tenders/${encodeURIComponent(id)}/forms`) : Promise.resolve(null),
    sec === "proposal" ? serverApi<ProposalData>(`/api/tenders/${encodeURIComponent(id)}/proposal`) : Promise.resolve(null),
    sec === "result" ? serverApi<ResultData>(`/api/tenders/${encodeURIComponent(id)}/result`) : Promise.resolve(null),
  ]);
  if (!t || !("id" in t)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>{"That tender isn't there, or it isn't one of your bids."}</p>;
  return <div className="nl-scope"><TenderView initial={t} staff={board?.staff ?? []} section={sec} bid={bid && "questions" in bid ? bid : null} forms={forms && "forms" in forms ? forms : null} proposal={proposal && "sections" in proposal ? proposal : null} result={result && "questions" in result ? result : null} /></div>;
}
