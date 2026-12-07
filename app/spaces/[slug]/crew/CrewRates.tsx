"use client";

// Crew rates in the Rentals space. Since 7 Dec 2026 there's one crew rate card for pay and client
// charge, changed on Rates and IR35; this shows it as the space uses it: each position's client charge
// and pay in the same unit, the margin, and whether clients see it on the rate card (never the pay).
// Picking a role on a hire's crew line or crew job fills these in; they can still be changed there.
import Link from "next/link";
import { th, td } from "@/components/rentals/shared";
import { card, h2, muted } from "@/lib/twsUi";
import { rateLabel } from "@/lib/crewRates";

export type CrewRateRow = { id: number; role: string; workerType?: string; unit: string; hours: number | null; payRate: number | null; chargeRate: number | null; notes: string | null; onRateCard: boolean; archived: boolean; sortOrder: number };

export default function CrewRates({ slug, initial }: { slug: string; initial: CrewRateRow[] }) {
  const margin = (r: CrewRateRow) => (r.payRate != null && r.chargeRate != null && r.chargeRate > 0 ? Math.round(((r.chargeRate - r.payRate) / r.chargeRate) * 100) : null);
  return (
    <section style={card} className="flex flex-col gap-3 min-w-0" aria-label="Crew rates">
      <div className="flex justify-between gap-2 flex-wrap items-baseline">
        <h2 style={h2}>Crew rates</h2>
        <Link href={`/spaces/${slug}/crew/pay-rates`} className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>Change rates →</Link>
      </div>
      <p className="text-xs" style={muted}>From the one crew rate card (Rates and IR35): what the client is charged and what we pay for each position, ex VAT. Pick the role when you add a crew line or crew job to a hire and these fill in; you can still change them for that hire.</p>
      {initial.length === 0 ? <p className="text-sm" style={muted}>No positions on the crew rate card yet.</p> : (
        <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
          <thead><tr>{["Position", "Client charge", "Pay", "Margin", "Rate card"].map((h, i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
          <tbody>{initial.map(r => (
            <tr key={r.id}>
              <td style={{ ...td, fontWeight: 600 }}>{r.role}{r.workerType ? <span className="text-xs font-normal" style={muted}> · {r.workerType === "crew" ? "crew" : "freelancer"}</span> : null}{r.notes ? <span className="block text-xs font-normal" style={muted}>{r.notes}</span> : null}</td>
              <td style={td}>{rateLabel(r.chargeRate, r.unit, r.hours) ?? <span style={muted}>Not set</span>}</td>
              <td style={td}>{rateLabel(r.payRate, r.unit, r.hours) ?? <span style={muted}>See the card</span>}</td>
              <td style={td}>{margin(r) == null ? "—" : `${margin(r)}%`}</td>
              <td style={td}>{r.onRateCard && r.chargeRate != null ? "Shown" : <span style={muted}>Hidden</span>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
    </section>
  );
}
