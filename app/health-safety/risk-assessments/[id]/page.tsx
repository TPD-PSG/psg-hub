// Group H&S stage 3 (10 Dec 2026): one risk assessment, its editor (board 3). Same API and checks as the browser.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../../HsHeader";
import RaEditorView from "./RaEditorView";
import type { RaDetail } from "@/lib/hsRa";
import type { HsOverview } from "@/lib/hsOverview";

export const metadata = { title: "Risk assessment · Health & Safety · PSG Hub" };

export default async function RiskAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, ov] = await Promise.all([serverApi<RaDetail>(`/api/hs/ras/${Number(id) || 0}`), serverApi<HsOverview>("/api/hs/overview")]);
  const ok = data && "ra" in data;
  return (
    <div className="max-w-[1400px] mx-auto space-y-5">
      <HsHeader on={ok && (data.ra.packId || data.ra.library) ? "/health-safety/show-rams" : "/health-safety/risk-assessments"} company={ok ? data.ra.company.code : null} companies={ov?.companies ?? []} />
      {ok ? <RaEditorView data={JSON.parse(JSON.stringify(data))} /> : (
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That risk assessment isn&apos;t here. <Link href="/health-safety/risk-assessments" className="text-blue-300 hover:underline">Back to the register</Link></p>
      )}
    </div>
  );
}
