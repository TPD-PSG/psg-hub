// Recruitment: write a new job (build plan stage 1, board 2, 10 Dec 2026). It starts as a draft.
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import RecHeader from "../../RecHeader";
import NewJobView from "./NewJobView";
import type { RecJobFormData } from "@/lib/recruitment";

export const metadata = { title: "New job · Recruitment · PSG Hub" };

export default async function NewJobPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const data = await serverApi<RecJobFormData>("/api/recruitment/jobs?form=1");
  const ok = data && "companies" in data && data.companies.length > 0;
  const me = Number((await auth())?.user?.id) || null;
  const code = ok ? (data.companies.find(c => c.code === company)?.code ?? data.companies[0].code) : null;
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <RecHeader on="/recruitment/jobs" company={null} companies={[]} filter={false} />
      {ok && code ? <NewJobView form={data} company={code} me={me} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Recruitment is for Hub staff.</p>}
    </div>
  );
}
