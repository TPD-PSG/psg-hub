// One applicant's record (build plan stage 4, board 4, 10 Dec 2026). Same API and checks as the browser.
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import type { RecApplicantFull } from "@/lib/recruitmentRecord";
import RecHeader from "../../RecHeader";
import ApplicantView from "./ApplicantView";

export const metadata = { title: "Applicant · Recruitment · PSG Hub" };

export default async function RecApplicantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [a, session] = await Promise.all([serverApi<RecApplicantFull>(`/api/recruitment/applicants/${Number(id) || 0}`), auth()]);
  const meId = Number((session?.user as { id?: string } | undefined)?.id ?? 0);
  const admin = (session?.user as { role?: string } | undefined)?.role === "admin";
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment/applicants" company={null} companies={[]} filter={false} />
      {a && "stages" in (a.job ?? {}) ? <ApplicantView initial={a} meId={meId} admin={admin} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That applicant isn&apos;t there, or they applied to a company you can&apos;t see.</p>}
    </div>
  );
}
