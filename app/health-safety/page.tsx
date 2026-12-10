// Group Health & Safety overview (build plan stage 1, 10 Dec 2026): counts by company, Needs you,
// where the risk sits now and what's coming up. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HsOverviewView from "./HsOverviewView";
import type { HsOverview } from "@/lib/hsOverview";

export const metadata = { title: "Health & Safety · PSG Hub" };

export default async function HealthSafetyPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company && /^[A-Z]{2,5}$/.test(company) ? company : null;
  const data = await serverApi<HsOverview>(`/api/hs/overview${code ? `?company=${code}` : ""}`);
  if (!data || !("companies" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>The Health &amp; Safety section is for Hub staff.</p>;
  return <HsOverviewView data={data} />;
}
