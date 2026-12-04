// Results (build brief, stage 6): Won and lost, and Feedback. Everyone sees the results of the bids
// they can see; the library's scores are for directors and BD.
import { serverApi } from "@/lib/serverApi";
import ResultsView, { type ResultsOverview } from "./ResultsView";

export const metadata = { title: "Tender results · PSG Hub" };

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const data = await serverApi<ResultsOverview>("/api/tenders/results");
  if (!data || !("tenders" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Tender results are for PSG staff.</p>;
  return <div className="nl-scope"><ResultsView data={data} tab={tab === "feedback" ? "feedback" : "results"} /></div>;
}
