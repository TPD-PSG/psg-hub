// Applicants across all jobs (build plan stage 3, 10 Dec 2026): filter by job, stage, source, status,
// consent and date, and export what's shown. Same API and checks as the browser.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import { APPLICANT_STATUS, DEFAULT_STAGES, SOURCES, STATUS_LABEL } from "@/lib/recruitmentCore";
import type { RecApplicantList } from "@/lib/recruitmentBoard";
import RecHeader from "../RecHeader";
import { BtnLink, card, field, fieldStyle, muted, shortDay, sourceLabelShort } from "../recUi";

export const metadata = { title: "Applicants · Recruitment · PSG Hub" };
const KEYS = ["job", "stage", "source", "status", "consent", "from", "to", "q"] as const;

export default async function RecApplicantsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const k of KEYS) if (sp[k]) q.set(k, String(sp[k]).slice(0, 100));
  const data = await serverApi<RecApplicantList>(`/api/recruitment/applicants?${q}`);
  const ok = data && "rows" in data;
  const sel = (name: string, label: string, options: [string, string][]) => (
    <label className="text-xs space-y-1 block" style={muted}><span>{label}</span>
      <select name={name} defaultValue={sp[name] ?? ""} className={field} style={fieldStyle}>
        <option value="">Any</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment/applicants" company={null} companies={[]} filter={false} />
      {!ok ? <p className="text-sm" style={muted}>Recruitment is for Hub staff.</p> : (
        <>
          <form method="get" className="rounded-xl border p-3 grid gap-3 sm:grid-cols-4 lg:grid-cols-8 items-end" style={card} aria-label="Filters">
            {sel("job", "Job", data.jobs.map(j => [String(j.id), `${j.title}${j.status === "open" ? "" : ` (${j.status})`}`]))}
            {sel("stage", "Stage", DEFAULT_STAGES.map(s => [s.key, s.label]))}
            {sel("source", "Source", Object.entries(SOURCES))}
            {sel("status", "Status", APPLICANT_STATUS.map(s => [s, STATUS_LABEL[s]]))}
            {sel("consent", "Keep details", [["job", "This job only"], ["any", "Any job (talent pool)"]])}
            <label className="text-xs space-y-1 block" style={muted}><span>Applied from</span><input type="date" name="from" defaultValue={sp.from ?? ""} className={field} style={fieldStyle} /></label>
            <label className="text-xs space-y-1 block" style={muted}><span>Applied to</span><input type="date" name="to" defaultValue={sp.to ?? ""} className={field} style={fieldStyle} /></label>
            <label className="text-xs space-y-1 block" style={muted}><span>Name or email</span><input name="q" defaultValue={sp.q ?? ""} className={field} style={fieldStyle} /></label>
            <div className="flex flex-wrap gap-2 sm:col-span-4 lg:col-span-8">
              <button type="submit" className="text-sm font-bold px-3 py-1.5" style={{ background: "#C9D2F0", color: "#000C3B" }}>Filter</button>
              <Link href="/recruitment/applicants" className="text-sm px-3 py-1.5 no-underline" style={{ color: "#C9D2F0" }}>Clear</Link>
              <span className="ml-auto"><BtnLink href={`/api/recruitment/applicants?${new URLSearchParams([...q.entries(), ["format", "csv"]])}`}>Export to Excel (CSV)</BtnLink></span>
            </div>
          </form>
          <section className="rounded-xl border overflow-x-auto" style={card} aria-label="Applicants">
            <p className="text-sm px-4 pt-3 m-0" style={muted}>{data.total === data.shown ? `${data.total} applicants` : `Showing the newest ${data.shown} of ${data.total}. Narrow the filters, or export to see them all.`}</p>
            {data.rows.length ? (
              <table className="w-full text-sm mt-2">
                <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="px-4 py-2 font-normal">Applicant</th><th className="px-2 py-2 font-normal">Job</th><th className="px-2 py-2 font-normal">Stage</th><th className="px-2 py-2 font-normal">Status</th><th className="px-2 py-2 font-normal">Source</th><th className="px-4 py-2 font-normal">Applied</th></tr></thead>
                <tbody>
                  {data.rows.map(r => (
                    <tr key={r.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="px-4 py-2"><Link href={`/recruitment/applicants/${r.id}`} className="text-white font-semibold no-underline">{r.name}</Link><br /><span className="text-xs" style={muted}>{r.email}</span></td>
                      <td className="px-2 py-2"><Link href={`/recruitment/jobs/${r.jobId}/board`} className="no-underline" style={{ color: "#C9D2F0" }}>{r.job}</Link> <span className="text-xs" style={muted}>{r.code}</span></td>
                      <td className="px-2 py-2 text-white">{r.stage}</td>
                      <td className="px-2 py-2"><span className="text-white">{r.status}</span>{r.reason && <><br /><span className="text-xs" style={muted}>{r.reason}</span></>}</td>
                      <td className="px-2 py-2" style={muted}>{sourceLabelShort(r.source)}{r.consent.startsWith("Any") ? " · talent pool" : ""}</td>
                      <td className="px-4 py-2" style={muted}>{shortDay(r.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="text-sm px-4 pb-3" style={muted}>No applicants match.</p>}
          </section>
        </>
      )}
    </div>
  );
}
