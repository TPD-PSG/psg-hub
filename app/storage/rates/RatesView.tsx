"use client";

// Storage, stage 2 (9 Dec 2026): the rate card. Admins change it; everyone with Storage sees it.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import type { Rates } from "@/lib/storageBookingCore";
import { card, inp, muted, send } from "../bookings/BookingForm";

const FIELDS: [keyof Rates, string][] = [
  ["container20", "20ft container, £ a week"], ["container40", "40ft container, £ a week"], ["staffRate", "Loading staff, £ an hour per person"],
  ["minCallHours", "Minimum call (hours)"], ["depositWeeks", "Deposit: weeks upfront"], ["minWeeks", "Minimum term (weeks)"], ["noticeWeeks", "Notice after the term (weeks)"],
  ["twsPct", "TWS recharge: % of the weekly rate"],
];

export default function RatesView({ initial, canEdit }: { initial: Rates; canEdit: boolean }) {
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, String(initial[k])])) as Record<string, string>);
  const [tiers, setTiers] = useState(initial.tiers.map(t => ({ minWeeks: String(t.minWeeks), pct: String(t.pct) })));
  const [terms, setTerms] = useState(initial.terms);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const res = await send("/api/storage/rates", "PUT", { ...f, tiers: tiers.filter(t => t.minWeeks.trim() || t.pct.trim()), terms });
      if (res) await alertDialog("Rates saved. New bookings start from these.");
    } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-4 items-start" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Rate card">
        <h2 className="text-base font-bold text-white m-0">Rate card</h2>
        {FIELDS.map(([k, label]) => (
          <label key={k} className="flex flex-col gap-1 text-xs font-semibold" style={muted}>{label}
            <input inputMode="decimal" value={f[k]} disabled={!canEdit} onChange={e => setF(p => ({ ...p, [k]: e.target.value }))} style={inp} />
          </label>
        ))}
        <p className="text-xs m-0" style={muted}>Inside spaces (bays, racking and cages) are priced on each booking.</p>
      </section>
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Long-term discount">
        <h2 className="text-base font-bold text-white m-0">Long-term discount</h2>
        <p className="text-xs m-0" style={muted}>A booking with a minimum term of at least these weeks gets this discount off the weekly fee, unless it&apos;s changed on the booking.</p>
        {tiers.length === 0 && <p className="text-sm m-0" style={muted}>No tiers yet: no discount unless one is typed on the booking.</p>}
        {tiers.map((t, i) => (
          <div key={i} className="flex gap-2 items-end">
            <label className="flex flex-col gap-1 text-xs font-semibold flex-1" style={muted}>From weeks<input inputMode="numeric" value={t.minWeeks} disabled={!canEdit} onChange={e => setTiers(p => p.map((x, j) => (j === i ? { ...x, minWeeks: e.target.value } : x)))} style={inp} /></label>
            <label className="flex flex-col gap-1 text-xs font-semibold flex-1" style={muted}>Discount %<input inputMode="decimal" value={t.pct} disabled={!canEdit} onChange={e => setTiers(p => p.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)))} style={inp} /></label>
            {canEdit && <button type="button" onClick={() => setTiers(p => p.filter((_, j) => j !== i))} className="text-xs underline pb-2" style={{ color: "#F49AA8" }} aria-label={`Remove tier ${i + 1}`}>Remove</button>}
          </div>
        ))}
        {canEdit && tiers.length < 10 && <button type="button" onClick={() => setTiers(p => [...p, { minWeeks: "", pct: "" }])} className="self-start text-sm underline" style={{ color: "#C9D2F0" }}>+ Add a tier</button>}
      </section>
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Storage terms">
        <h2 className="text-base font-bold text-white m-0">Storage terms</h2>
        <p className="text-xs m-0" style={muted}>Sent with every quote, on its own page of the PDF and on the client&apos;s quote link. A blank line starts a new paragraph.</p>
        <textarea value={terms} disabled={!canEdit} onChange={e => setTerms(e.target.value)} rows={14} style={inp} maxLength={8000} aria-label="Storage terms" />
      </section>
      {canEdit ? (
        <div><button type="button" disabled={busy} onClick={() => void save()} className="px-4 py-2 rounded text-sm font-bold disabled:opacity-50" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Save rates</button></div>
      ) : <p className="text-sm m-0" style={muted}>Only admins can change the rates.</p>}
    </div>
  );
}
