// Recruitment overview (build plan stage 1, board 1 of the mock-ups, 10 Dec 2026). Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import RecHeader from "./RecHeader";
import { BtnLink } from "./recUi";
import RecOverviewView from "./RecOverviewView";
import type { RecOverview } from "@/lib/recruitment";

export const metadata = { title: "Recruitment · PSG Hub" };

export default async function RecruitmentPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company === "PSG" || company === "TWS" ? company : null;
  const data = await serverApi<RecOverview>(`/api/recruitment/overview${code ? `?company=${code}` : ""}`);
  const ok = data && "counts" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment" company={ok ? data.company : null} companies={ok ? data.companies : []} actions={ok && data.companies.length ? <BtnLink kind="primary" href={`/recruitment/jobs/new${code ? `?company=${code}` : ""}`}>+ New job</BtnLink> : undefined} />
      {ok ? <RecOverviewView data={data} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Recruitment is for Hub staff.</p>}
    </div>
  );
}
