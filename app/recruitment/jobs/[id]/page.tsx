// One recruitment job (build plan stage 1, board 2, 10 Dec 2026): its details, the director's
// approval, who can see it and its log. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import RecHeader from "../../RecHeader";
import JobView from "./JobView";
import type { RecJobFormData, RecJobFull } from "@/lib/recruitment";

export const metadata = { title: "Job · Recruitment · PSG Hub" };

export default async function RecJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [job, form] = await Promise.all([serverApi<RecJobFull>(`/api/recruitment/jobs/${Number(id) || 0}`), serverApi<RecJobFormData>("/api/recruitment/jobs?form=1")]);
  const ok = job && "slug" in job && form && "companies" in form;
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <RecHeader on="/recruitment/jobs" company={null} companies={[]} filter={false} />
      {ok ? <JobView job={job} form={form} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That job isn&apos;t there, or it&apos;s for a company you can&apos;t see.</p>}
    </div>
  );
}
