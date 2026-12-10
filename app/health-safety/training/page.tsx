// Group H&S stage 4 (10 Dec 2026): training and tickets (board 5). Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../HsHeader";
import TrainingView from "./TrainingView";
import type { TrainingMatrix } from "@/lib/hsTraining";

export const metadata = { title: "Training and tickets · Health & Safety · PSG Hub" };

export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company && /^[A-Z]{2,5}$/.test(company) ? company : null;
  const data = await serverApi<TrainingMatrix>("/api/hs/training");
  const ok = data && "people" in data;
  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <HsHeader on="/health-safety/training" company={ok && data.companies.some(c => c.code === code) ? code : null} companies={ok ? data.companies : []} />
      {ok ? <TrainingView data={data} code={code} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Training and tickets are for Hub staff.</p>}
    </div>
  );
}
