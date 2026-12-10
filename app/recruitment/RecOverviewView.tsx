// Recruitment overview (build plan stage 1, board 1, 10 Dec 2026): the counts, Needs you and the
// current jobs. Applicants, interviews and sources join it in later stages.
import Link from "next/link";
import type { RecOverview } from "@/lib/recruitment";
import { Badge, Panel, Tile, card, muted, plural, shortDay } from "./recUi";

export default function RecOverviewView({ data: d }: { data: RecOverview }) {
  const c = d.counts;
  if (!d.companies.length) return <p className="text-sm" style={muted}>You can&apos;t see either recruiting company yet. An admin links them to your companies in Templates and approvers.</p>;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Tile label="Open jobs" value={c.open} sub={c.waiting ? `${c.waiting} waiting for approval` : `${c.live} on the careers pages`} alert={c.waiting > 0} />
        <Tile label="Live" value={c.live} sub="on the careers pages" />
        <Tile label="Closing soon" value={c.closingSoon} sub="in the next 14 days" />
        <Tile label="Drafts" value={c.drafts} sub={`${plural(c.toHire, "person", "people")} to hire across current jobs`} />
      </div>

      <Panel title="Needs you">
        {d.needs.length ? (
          <ul className="m-0 p-0 list-none divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
            {d.needs.map((n, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm text-white">
                <span>{n.text}</span>
                <Link href={n.href} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>{n.kind === "approve_job" ? "Review" : "Open"}</Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm m-0" style={muted}>Nothing waiting for you.</p>}
      </Panel>

      <section className="rounded-xl border overflow-x-auto" style={card} aria-label="Jobs">
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 className="text-base font-bold text-white m-0">Jobs</h2>
          <Link href={`/recruitment/jobs${d.company ? `?company=${d.company}` : ""}`} className="text-sm no-underline" style={{ color: "#C9D2F0" }}>All jobs</Link>
        </div>
        {d.jobs.length ? (
          <table className="w-full text-sm mt-2">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="px-4 py-2 font-normal">Job</th><th className="px-2 py-2 font-normal">Company</th><th className="px-2 py-2 font-normal">Status</th><th className="px-4 py-2 font-normal">Closing</th></tr></thead>
            <tbody>
              {d.jobs.map(j => (
                <tr key={j.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="px-4 py-2"><Link href={`/recruitment/jobs/${j.id}`} className="text-white font-semibold no-underline hover:underline">{j.title}</Link>{j.priority === "high" && <span className="ml-2 text-xs" style={{ color: "#F2C46B" }}>High priority</span>}</td>
                  <td className="px-2 py-2" style={muted}>{j.company}</td>
                  <td className="px-2 py-2"><Badge tone={j.state.tone}>{j.state.label}</Badge></td>
                  <td className="px-4 py-2" style={muted}>{j.closingDate ? `Closes ${shortDay(j.closingDate)}` : "No date"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="px-4 pb-4 text-sm" style={muted}>No current jobs. Start one with New job.</p>}
      </section>

      <p className="text-xs m-0" style={muted}>Every job uses the ten stages from Sage: {d.stages.join(", ")}. Applicants&apos; data is kept for 6 months after a job closes, or 12 months for the talent pool, then deleted.</p>
    </div>
  );
}
