// Group H&S stage 5 (10 Dec 2026): inspections and checks (board 6). Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../HsHeader";
import ChecksView from "./ChecksView";
import type { ChecksPage } from "@/lib/hsChecks";

export const metadata = { title: "Inspections and checks · Health & Safety · PSG Hub" };

export default async function ChecksRoute({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company && /^[A-Z]{2,5}$/.test(company) ? company : null;
  const data = await serverApi<ChecksPage>("/api/hs/checks");
  const ok = data && "lines" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/checks" company={ok && data.companies.some(c => c.code === code) ? code : null} companies={ok ? data.companies : []} />
      {ok ? <ChecksView data={data} code={code} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Inspections and checks are for Hub staff.</p>}
    </div>
  );
}
