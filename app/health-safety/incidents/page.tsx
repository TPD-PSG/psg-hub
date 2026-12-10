// Group Health & Safety: accidents, incidents and their actions across every show and workshop (the
// page that was /health-safety until 10 Dec 2026), filtered by company. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HealthSafetyView, { type HSData } from "../HealthSafetyView";
import HsHeader from "../HsHeader";
import type { HsOverview } from "@/lib/hsOverview";

export const metadata = { title: "Incidents · Health & Safety · PSG Hub" };

export default async function HsIncidentsPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company && /^[A-Z]{2,5}$/.test(company) ? company : null;
  const [data, ov] = await Promise.all([
    serverApi<HSData>("/api/health-safety"),
    serverApi<HsOverview>(`/api/hs/overview${code ? `?company=${code}` : ""}`),
  ]);
  const picked = ov?.companies.find(c => c.code === ov.company) ?? null;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/incidents" company={ov?.company ?? null} companies={ov?.companies ?? []} />
      <HealthSafetyView key={picked?.code ?? "all"} initial={data && typeof data === "object" && "incidents" in data ? data : null}
        scope={picked ? { productions: picked.productions, entityId: picked.entityId, hsCompanyId: picked.id } : null} />
    </div>
  );
}
