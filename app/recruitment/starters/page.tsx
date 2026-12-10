// New starters (build plan stage 5, 10 Dec 2026): everyone who has signed an offer, their start date,
// onboarding progress, staff record and payroll. Same API and checks as the browser.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import type { RecStarterRow } from "@/lib/recruitmentOffers";
import RecHeader from "../RecHeader";
import { Badge, card, muted } from "../recUi";

export const metadata = { title: "New starters · Recruitment · PSG Hub" };

const PAY: Record<string, [string, "good" | "warn" | "bad" | "none"]> = { done: ["In Sage", "good"], with_finance: ["With Finance", "warn"], form_in: ["Form in", "none"], no_form: ["No form yet", "bad"] };
const ukLong = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export default async function StartersPage() {
  const rows = await serverApi<RecStarterRow[]>("/api/recruitment/starters");
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment/starters" company={null} companies={[]} filter={false} />
      {!Array.isArray(rows) ? <p className="text-sm" style={muted}>Recruitment is for Hub staff.</p> : !rows.length ? (
        <p className="text-sm" style={muted}>No new starters yet. People appear here when they sign an offer.</p>
      ) : (
        <section className="rounded-xl border overflow-x-auto" style={card} aria-label="New starters">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="px-4 py-2 font-normal">Who</th><th className="px-4 py-2 font-normal">Starts</th><th className="px-4 py-2 font-normal">Onboarding</th><th className="px-4 py-2 font-normal">Right to work</th><th className="px-4 py-2 font-normal">Staff record</th><th className="px-4 py-2 font-normal">Payroll</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.applicantId} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="px-4 py-2"><Link href={`/recruitment/applicants/${r.applicantId}`} className="text-white font-semibold no-underline">{r.name}</Link><div className="text-xs" style={muted}>{r.jobTitle} · {r.company}</div></td>
                  <td className="px-4 py-2 text-white whitespace-nowrap">{ukLong(r.startDate)}</td>
                  <td className="px-4 py-2 text-white tabular-nums">{r.done} of {r.of}</td>
                  <td className="px-4 py-2">{r.rtw ? <Badge tone="good">Checked</Badge> : <Badge tone={r.late ? "bad" : "warn"}>{r.late ? "Not checked: can't start" : "To check"}</Badge>}</td>
                  <td className="px-4 py-2">{r.staffAt ? <span className="text-white">Made · {r.files} files</span> : <span style={muted}>On the start date</span>}</td>
                  <td className="px-4 py-2"><Badge tone={PAY[r.payroll][1]}>{PAY[r.payroll][0]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
