// Group H&S stage 3 (10 Dec 2026): the risk assessment register (board 2). Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../HsHeader";
import RaRegisterView from "./RaRegisterView";
import type { RaRegister } from "@/lib/hsRa";

export const metadata = { title: "Risk assessments · Health & Safety · PSG Hub" };

export default async function RiskAssessmentsPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const code = company && /^[A-Z]{2,5}$/.test(company) ? company : null;
  const data = await serverApi<RaRegister>("/api/hs/ras");
  const ok = data && "ras" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/risk-assessments" company={ok && data.companies.some(c => c.code === code) ? code : null} companies={ok ? data.companies : []} />
      {ok ? <RaRegisterView data={data} code={code} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Risk assessments are for Hub staff.</p>}
    </div>
  );
}
