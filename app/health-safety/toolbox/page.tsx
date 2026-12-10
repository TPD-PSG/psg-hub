// Group H&S stage 6 (10 Dec 2026): toolbox talks with attendance. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../HsHeader";
import ToolboxView from "./ToolboxView";
import type { ToolboxPage } from "@/lib/hsIncidents";

export const metadata = { title: "Toolbox talks · Health & Safety · PSG Hub" };

export default async function ToolboxRoute({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company && /^[A-Z]{2,5}$/.test(company) ? company : null;
  const data = await serverApi<ToolboxPage>("/api/hs/toolbox");
  const ok = data && "talks" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/toolbox" company={ok && data.companies.some(c => c.code === code) ? code : null} companies={ok ? data.companies : []} />
      {ok ? <ToolboxView data={data} code={code} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Toolbox talks are for Hub staff.</p>}
    </div>
  );
}
