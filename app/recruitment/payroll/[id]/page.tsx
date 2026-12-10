// A new starter's payroll details for Finance to add to Sage (Recruitment stage 5, 10 Dec 2026).
// Finance and admins only; every look is logged on the applicant.
import { serverApi } from "@/lib/serverApi";
import type { payrollDetails } from "@/lib/recruitmentOffers";
import PayrollView from "./PayrollView";

export const metadata = { title: "New starter payroll · PSG Hub", robots: { index: false, follow: false } };

type P = Exclude<NonNullable<Awaited<ReturnType<typeof payrollDetails>>>, "forbidden">;

export default async function PayrollPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await serverApi<P>(`/api/recruitment/payroll/${Number(id) || 0}`);
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-xl font-bold text-white m-0">New starter payroll</h1>
      {p && "applicantId" in p ? <PayrollView p={p} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Only Finance can see this, and only once the person has started.</p>}
    </div>
  );
}
