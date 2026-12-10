// Recruitment reports (build plan stage 6, 10 Dec 2026): applicants by stage and by source, days to hire,
// each job's numbers, and how many were deleted on the keeping rules. Same API and checks as the browser.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import type { RecReports } from "@/lib/recruitmentPool";
import RecHeader from "../RecHeader";
import { card, field, fieldStyle, muted, plural } from "../recUi";

export const metadata = { title: "Reports · Recruitment · PSG Hub" };

function Bar({ n, of }: { n: number; of: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 min-w-[60px]" style={{ background: "rgba(255,255,255,0.06)" }} aria-hidden="true">
        <div className="h-2" style={{ width: `${of ? Math.max(n ? 3 : 0, Math.round((n / of) * 100)) : 0}%`, background: "#C9D2F0", borderRadius: "0 4px 4px 0" }} />
      </div>
      <span className="tabular-nums text-white w-10 text-right">{n}</span>
    </div>
  );
}

export default async function RecReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const k of ["from", "to", "company"]) if (sp[k]) q.set(k, String(sp[k]).slice(0, 20));
  const r = await serverApi<RecReports>(`/api/recruitment/reports?${q}`);
  const top = r ? Math.max(1, ...r.byStage.map(s => s.active + s.hired)) : 1;
  const topSource = r ? Math.max(1, ...r.bySource.map(s => s.applicants)) : 1;
  const th = "px-4 py-2 font-normal";
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment/reports" company={null} companies={[]} filter={false} />
      {!r || !("byStage" in r) ? <p className="text-sm" style={muted}>Recruitment is for Hub staff.</p> : (
        <>
          <form className="flex flex-wrap items-end gap-3" method="get">
            <label className="text-xs space-y-1 block" style={muted}><span>From</span><input type="date" name="from" defaultValue={r.from} className={field} style={fieldStyle} /></label>
            <label className="text-xs space-y-1 block" style={muted}><span>To</span><input type="date" name="to" defaultValue={r.to} className={field} style={fieldStyle} /></label>
            <label className="text-xs space-y-1 block" style={muted}><span>Company</span>
              <select name="company" defaultValue={sp.company ?? ""} className={field} style={fieldStyle}><option value="">Both</option><option value="PSG">Production Solutions Group</option><option value="TWS">The Workshop Stoke</option></select>
            </label>
            <button type="submit" className="text-sm font-bold px-3 py-1.5" style={{ background: "#C9D2F0", color: "#000C3B" }}>Show</button>
          </form>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["Applicants", r.total, `applied ${r.from} to ${r.to}`],
              ["Hired", r.daysToHire.hires.length, "signed an offer"],
              ["Days to hire", r.daysToHire.median ?? "–", "median, applied to signed"],
              ["Deleted on the rules", r.deleted.jobOnly + r.deleted.talentPool, `${r.dueSoon} more due in the next 30 days`],
            ].map(([l, v, s]) => (
              <section key={String(l)} className="rounded-xl border px-4 py-3" style={card} aria-label={String(l)}>
                <div className="text-[11px] uppercase tracking-wider" style={muted}>{l}</div>
                <div className="text-2xl font-semibold tabular-nums text-white mt-1">{v}</div>
                <div className="text-xs" style={muted}>{s}</div>
              </section>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border p-4 space-y-2" style={card} aria-label="Applicants by stage">
              <h2 className="text-base font-bold text-white m-0">Where applicants are now</h2>
              <p className="text-xs m-0" style={muted}>People still in the running, by stage. {plural(r.disqualified, "applicant")} disqualified.</p>
              <table className="w-full text-sm"><tbody>
                {r.byStage.map(s => <tr key={s.key}><td className="py-1 pr-3 text-white whitespace-nowrap">{s.label}</td><td className="py-1 w-full"><Bar n={s.active + s.hired} of={top} /></td></tr>)}
              </tbody></table>
            </section>
            <section className="rounded-xl border p-4 space-y-2 overflow-x-auto" style={card} aria-label="Applicants by source">
              <h2 className="text-base font-bold text-white m-0">Where applicants came from</h2>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="py-1 font-normal">Source</th><th className="py-1 font-normal">Applicants</th><th className="py-1 font-normal text-right">Interviewed</th><th className="py-1 font-normal text-right">Hired</th></tr></thead>
                <tbody>
                  {!r.bySource.length && <tr><td colSpan={4} className="py-2" style={muted}>No applicants in these dates.</td></tr>}
                  {r.bySource.map(s => <tr key={s.source} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}><td className="py-1 pr-3 text-white">{s.source}</td><td className="py-1 w-1/2"><Bar n={s.applicants} of={topSource} /></td><td className="py-1 text-right tabular-nums text-white">{s.interviewed}</td><td className="py-1 text-right tabular-nums text-white">{s.hired}</td></tr>)}
                </tbody>
              </table>
            </section>
          </div>
          <section className="rounded-xl border overflow-x-auto" style={card} aria-label="Jobs">
            <h2 className="text-base font-bold text-white m-0 px-4 pt-4">Jobs</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className={th}>Job</th><th className={th}>Status</th><th className={`${th} text-right`}>Applicants</th><th className={`${th} text-right`}>Still in the running</th><th className={`${th} text-right`}>Hired</th><th className={`${th} text-right`}>Days open</th></tr></thead>
              <tbody>
                {!r.jobs.length && <tr><td colSpan={6} className="px-4 py-2" style={muted}>No jobs in these dates.</td></tr>}
                {r.jobs.map(j => (
                  <tr key={j.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-4 py-2"><Link href={`/recruitment/jobs/${j.id}`} className="text-white font-semibold no-underline">{j.title}</Link> <span className="text-xs" style={muted}>{j.company}</span></td>
                    <td className="px-4 py-2 text-white capitalize">{j.status}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-white">{j.applicants}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-white">{j.active}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-white">{j.hired}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-white">{j.daysOpen}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {r.daysToHire.hires.length > 0 && (
            <section className="rounded-xl border p-4 space-y-2" style={card} aria-label="Days to hire">
              <h2 className="text-base font-bold text-white m-0">Days to hire</h2>
              <p className="text-xs m-0" style={muted}>From the day they applied to the day they signed their offer.</p>
              <ul className="text-sm m-0 pl-4 space-y-0.5">
                {r.daysToHire.hires.map(h => <li key={h.id} className="text-white"><Link href={`/recruitment/applicants/${h.id}`} className="text-white no-underline">{h.job}</Link> <span style={muted}>({h.company})</span>: {plural(h.days, "day")}</li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
