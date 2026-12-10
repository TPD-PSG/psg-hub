// Group H&S stage 2 (10 Dec 2026): Policy and arrangements. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../HsHeader";
import HsPolicyView from "./HsPolicyView";
import type { HsOverview } from "@/lib/hsOverview";
import type { PolicyPage } from "@/lib/hsPolicy";

export const metadata = { title: "Policy and arrangements · Health & Safety · PSG Hub" };

export default async function HsPolicyPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company && /^[A-Z]{2,5}$/.test(company) ? company : null;
  const [data, ov] = await Promise.all([serverApi<PolicyPage>("/api/hs/policy"), serverApi<HsOverview>(`/api/hs/overview${code ? `?company=${code}` : ""}`)]);
  const picked = ov?.companies.find(c => c.code === ov.company) ?? null;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/policy" company={ov?.company ?? null} companies={ov?.companies ?? []} />
      {data && "versions" in data ? <HsPolicyView key={picked?.code ?? "all"} data={data} company={picked ? { id: picked.id, code: picked.code, name: picked.name } : null} />
        : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Policy and arrangements are for Hub staff.</p>}
    </div>
  );
}
