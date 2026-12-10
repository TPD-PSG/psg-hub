// Recruitment jobs list (build plan stage 1, 10 Dec 2026): current jobs, or every job with ?show=all.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import RecHeader from "../RecHeader";
import { Badge, BtnLink, card, muted, shortDay } from "../recUi";
import type { listJobs } from "@/lib/recruitment";

type Jobs = Awaited<ReturnType<typeof listJobs>>;
export const metadata = { title: "Jobs · Recruitment · PSG Hub" };

export default async function RecJobsPage({ searchParams }: { searchParams: Promise<{ company?: string; show?: string }> }) {
  const { company, show } = await searchParams;
  const code = company === "PSG" || company === "TWS" ? company : null;
  const all = show === "all";
  const data = await serverApi<Jobs>(`/api/recruitment/jobs?${new URLSearchParams({ ...(code ? { company: code } : {}), ...(all ? { show: "all" } : {}) })}`);
  const ok = data && "jobs" in data;
  const q = (extra: Record<string, string>) => `?${new URLSearchParams({ ...(code ? { company: code } : {}), ...extra })}`;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment/jobs" company={ok ? data.company : null} companies={ok ? data.companies : []} actions={ok && data.companies.length ? <BtnLink kind="primary" href={`/recruitment/jobs/new${code ? `?company=${code}` : ""}`}>+ New job</BtnLink> : undefined} />
      {!ok ? <p className="text-sm" style={muted}>Recruitment is for Hub staff.</p> : (
        <section className="rounded-xl border overflow-x-auto" style={card} aria-label="Jobs">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
            <h2 className="text-base font-bold text-white m-0">{all ? "Every job" : "Current jobs"}</h2>
            <Link href={`/recruitment/jobs${q(all ? {} : { show: "all" })}`} className="text-sm no-underline" style={{ color: "#C9D2F0" }}>{all ? "Current jobs only" : "Show filled and closed jobs too"}</Link>
          </div>
          {data.jobs.length ? (
            <table className="w-full text-sm mt-2">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="px-4 py-2 font-normal">Job</th><th className="px-2 py-2 font-normal">Company</th><th className="px-2 py-2 font-normal">Hiring manager</th><th className="px-2 py-2 font-normal">Status</th><th className="px-4 py-2 font-normal">Closing</th></tr></thead>
              <tbody>
                {data.jobs.map(j => (
                  <tr key={j.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-4 py-2"><Link href={`/recruitment/jobs/${j.id}`} className="text-white font-semibold no-underline hover:underline">{j.title}</Link><div className="text-xs" style={muted}>{[j.team, j.location].filter(Boolean).join(" · ")}</div></td>
                    <td className="px-2 py-2" style={muted}>{j.company}</td>
                    <td className="px-2 py-2" style={muted}>{j.hiringManager ?? "—"}</td>
                    <td className="px-2 py-2"><Badge tone={j.state.tone}>{j.state.label}</Badge></td>
                    <td className="px-4 py-2" style={muted}>{j.closingDate ? shortDay(j.closingDate) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="px-4 pb-4 text-sm" style={muted}>{all ? "No jobs yet." : "No current jobs."}</p>}
        </section>
      )}
    </div>
  );
}
