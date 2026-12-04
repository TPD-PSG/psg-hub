// Tenders and bids: the pipeline (build brief, stage 1). The same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import TendersBoard from "./TendersBoard";
import type { BoardData } from "./tenderUi";

export const metadata = { title: "Tenders pipeline · PSG Hub" };

export default async function TendersPage() {
  const data = await serverApi<BoardData>("/api/tenders");
  if (!data || !("tenders" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Tenders and bids are for PSG staff.</p>;
  return <div className="nl-scope"><TendersBoard initial={data} /></div>;
}
