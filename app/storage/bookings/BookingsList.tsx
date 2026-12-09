"use client";

// Storage, stage 2 (9 Dec 2026): the bookings, filtered by where they are.
import Link from "next/link";
import { useState } from "react";
import { fmtDate } from "@/lib/format";
import { depositState, gbp, money, STATUS_LABEL } from "@/lib/storageBookingCore";
import { card, muted, type BookingRow } from "./BookingForm";

const GROUPS: { key: string; label: string; statuses: string[] }[] = [
  { key: "open", label: "On now", statuses: ["pencil", "quote", "confirmed", "live", "ending"] },
  { key: "quotes", label: "Pencils and quotes", statuses: ["pencil", "quote"] },
  { key: "booked", label: "Confirmed and live", statuses: ["confirmed", "live", "ending"] },
  { key: "past", label: "Ended and cancelled", statuses: ["ended", "cancelled"] },
];
export const STATUS_TONE: Record<string, string> = { pencil: "#C9D2F0", quote: "#9CCBFF", confirmed: "#F2C46B", live: "#7FE0A8", ending: "#F49AA8", ended: "#7F8BC2", cancelled: "#7F8BC2" };

export default function BookingsList({ bookings }: { bookings: BookingRow[] }) {
  const [g, setG] = useState("open");
  const group = GROUPS.find(x => x.key === g)!;
  const shown = bookings.filter(b => group.statuses.includes(b.status));
  return (
    <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Bookings">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {GROUPS.map(x => (
          <button key={x.key} type="button" onClick={() => setG(x.key)} aria-pressed={g === x.key} className="px-3 py-1 rounded-full text-xs font-semibold"
            style={g === x.key ? { backgroundColor: "#C9D2F0", color: "#000C3B" } : { border: "1px solid #22307A", color: "#C9D2F0" }}>
            {x.label} ({bookings.filter(b => x.statuses.includes(b.status)).length})
          </button>
        ))}
      </div>
      {shown.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing here.</p> : (
        <div style={{ overflowX: "auto" }}>
          <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 720 }}>
            <thead><tr style={muted} className="text-left text-xs">
              <th className="py-2 pr-3">Booking</th><th className="py-2 pr-3">Client</th><th className="py-2 pr-3">Spaces</th><th className="py-2 pr-3">From</th><th className="py-2 pr-3 text-right">Weekly</th><th className="py-2 pr-3">Deposit</th><th className="py-2">Status</th>
            </tr></thead>
            <tbody>
              {shown.map(b => {
                const m = money({ rates: b.spaces.map(s => s.weeklyRate), discountPct: b.discountPct, minWeeks: b.minWeeks, depositWeeks: b.depositWeeks, staffRate: b.staffRate, minCallHours: 0, unloadStaff: 0, unloadHours: 0, loadOutStaff: 0, loadOutHours: 0 });
                return (
                  <tr key={b.id} className="border-t" style={{ borderColor: "#22307A" }}>
                    <td className="py-2 pr-3"><Link href={`/storage/bookings/${b.id}`} className="font-bold" style={{ color: "#C9D2F0" }}>{b.number}</Link></td>
                    <td className="py-2 pr-3 text-white">{b.client?.name ?? b.contactName ?? "—"}{b.forWhat ? <span className="block text-xs" style={muted}>{b.forWhat}</span> : null}</td>
                    <td className="py-2 pr-3 text-white">{b.spaces.map(s => s.space.code).join(", ")}</td>
                    <td className="py-2 pr-3 text-white">{fmtDate(b.startDate)}{b.endDate ? <span className="block text-xs" style={muted}>to {fmtDate(b.endDate)}</span> : null}</td>
                    <td className="py-2 pr-3 text-right text-white">{gbp(m.weekly)}</td>
                    <td className="py-2 pr-3 text-xs">{(() => {
                      if (!["confirmed", "live", "ending"].includes(b.status)) return <span style={muted}>—</span>;
                      const d = depositState(b);
                      return <span style={{ color: !d.cleared ? "#F2C46B" : d.runsOutSoon || d.runOut ? "#F49AA8" : "#7FE0A8", fontWeight: 700 }}>{d.label}</span>;
                    })()}</td>
                    <td className="py-2"><span className="text-xs font-bold" style={{ color: STATUS_TONE[b.status] }}>{STATUS_LABEL[b.status]}{b.status === "quote" && b.acceptedAt ? " · accepted" : ""}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
