"use client";

// Replacing TeamTrack, stage 4a (7 Dec 2026): the PSG pay rate card (day, half day, hour, overtime and
// minimum call for each role), who has their own rate, mileage, and each freelancer's IR35 standing.
// What PSG pays: PSG staff see it; admins and staff who can edit production settings change it.
import { useState } from "react";
import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { alertDialog } from "@/components/Dialogs";
import { useCrewHref } from "@/components/CrewBase";
import SelfBilling from "./SelfBilling";
import SafeWorking, { type SafeRules } from "./SafeWorking";
import Briefing from "./Briefing";

type ChargeUnit = "hour" | "day" | "job";
type CardRow = {
  id?: number; position: string; workerType: "crew" | "freelancer"; dayRate: number; halfDayRate: number | null; hourRate: number | null; overtimeAfter: number | null; overtimeRate: number | null; minHours: number | null; notes: string | null;
  chargeUnit: ChargeUnit | null; chargeRate: number | null; chargeHalfDayRate: number | null; chargeHours: number | null; clientNotes: string | null; onRateCard: boolean;
};
const CHARGE_UNIT: Record<ChargeUnit, string> = { hour: "an hour", day: "a day", job: "for the job" };
/** "£38.50 an hour (10 hrs)", "£250 a day (half £140)" */
const chargeText = (r: CardRow) => r.chargeRate == null || !r.chargeUnit ? null
  : `${gbp(r.chargeRate)} ${CHARGE_UNIT[r.chargeUnit]}${r.chargeUnit === "day" && r.chargeHalfDayRate != null ? ` (half ${gbp(r.chargeHalfDayRate)})` : ""}${r.chargeHours ? ` · ${r.chargeHours} hr day` : ""}`;
type Ir35Row = { id: number; name: string; discipline: string; status: string | null; reviewedAt: string | null; reviewDue: string | null; state: "needs" | "due" | "current"; stateLabel: string };
export type RatesData = {
  rates: CardRow[]; canEdit: boolean; mileRate: number; uplift: number; safe?: SafeRules; briefing?: string;
  ownRates: { id: number; crewId: number; name: string; position: string | null; dayRate: number; halfDayRate: number | null; hourRate: number | null; notes: string | null }[];
  ir35: Ir35Row[];
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const inp = "w-full min-w-0 rounded px-2 py-1.5 text-sm text-white border";
const gbp = (n: number | null | undefined) => (n == null ? "—" : `£${n % 1 ? n.toFixed(2) : n}`);
const IR35_CSV = "/api/crew-pay-rates/ir35/export";
const PILL: Record<Ir35Row["state"], string> = { current: "bg-green-900/50 text-green-300", due: "bg-yellow-900/50 text-yellow-300", needs: "bg-red-900/50 text-red-300" };

type Edit = { key: string; position: string; workerType: "crew" | "freelancer"; dayRate: string; halfDayRate: string; hourRate: string; minHours: string; notes: string;
  chargeUnit: "" | ChargeUnit; chargeRate: string; chargeHalfDayRate: string; chargeHours: string; clientNotes: string; onRateCard: boolean };
let seq = 0;
const s = (n: number | null | undefined) => (n == null ? "" : String(n));
const toEdit = (r?: CardRow, type: "crew" | "freelancer" = "freelancer"): Edit => ({ key: `r${seq++}`, position: r?.position ?? "", workerType: r?.workerType ?? type, dayRate: r && r.workerType !== "crew" ? s(r.dayRate) : "", halfDayRate: s(r?.halfDayRate), hourRate: s(r?.hourRate), minHours: s(r?.minHours), notes: r?.notes ?? "",
  chargeUnit: r?.chargeUnit ?? "", chargeRate: s(r?.chargeRate), chargeHalfDayRate: s(r?.chargeHalfDayRate), chargeHours: s(r?.chargeHours), clientNotes: r?.clientNotes ?? "", onRateCard: r?.onRateCard ?? true });
type Filter = "all" | "crew" | "freelancer";
const FILTERS: [Filter, string][] = [["all", "All"], ["crew", "Crew"], ["freelancer", "Freelancers"]];

function ChargeCell({ r }: { r: CardRow }) {
  const t = chargeText(r);
  if (!t) return <span className="text-xs" style={muted}>Not set</span>;
  return <span className="text-white">{t}{!r.onRateCard && <span className="block text-xs" style={muted}>not on the client rate card</span>}</span>;
}

function RateCard({ rates, canEdit, uplift, onSaved, onUplift }: { rates: CardRow[]; canEdit: boolean; uplift: number; onSaved: (r: CardRow[]) => void; onUplift: (n: number) => void }) {
  const [rows, setRows] = useState<Edit[] | null>(null); // null = not editing
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [up, setUp] = useState<string | null>(null);
  const set = (key: string, patch: Partial<Edit>) => setRows(rs => rs!.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const shows = (t: string) => filter === "all" || t === filter;

  async function save() {
    setBusy(true);
    try {
      const r = await fetch("/api/crew-pay-rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rates: rows!.map(r => ({ ...r, key: undefined })) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "That didn't save"); return; }
      onSaved(d.rates);
      setRows(null);
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  async function saveUplift() {
    if (up == null) return;
    setBusy(true);
    try {
      const r = await fetch("/api/crew-pay-rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uplift: up }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "That didn't save"); return; }
      onUplift(d.uplift); setUp(null);
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  const num = (r: Edit, k: Exclude<keyof Edit, "onRateCard">, label: string, ph: string) => (
    <label className="block text-xs min-w-0" style={muted}>{label}
      <input aria-label={`${label} for ${r.position || "this position"}`} value={r[k]} inputMode="decimal" onChange={e => set(r.key, { [k]: e.target.value })} placeholder={ph} className={inp} style={field} />
    </label>
  );
  const crewRows = rates.filter(r => r.workerType === "crew"), freeRows = rates.filter(r => r.workerType !== "crew");

  return (
    <section aria-label="Rate card" className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-white font-semibold m-0">Rate card: by position</h2>
        {canEdit && !rows && <button onClick={() => setRows(rates.map(r => toEdit(r)))} className="text-sm text-blue-400 hover:text-blue-300">Change rates</button>}
        {rows && (
          <div className="flex gap-3 items-center">
            <button onClick={() => setRows(null)} className="text-sm" style={muted}>Cancel</button>
            <button onClick={save} disabled={busy} className="text-white px-3 py-1.5 rounded text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save rates"}</button>
          </div>
        )}
      </div>
      <p className="text-xs m-0" style={muted}>What PSG pays someone booked via PSG, matched to their role by name; someone&apos;s own rate (on their profile) comes first. <strong className="text-white font-semibold">Crew</strong> are paid by the hour: every hour worked (less the unpaid break, under Safe working), topped up to the minimum call, with the overnight uplift on hours between 23:00 and 08:00. <strong className="text-white font-semibold">Freelancers</strong> are paid by the day: a day covers up to 12 hours, 6 hours or less is a half day (blank = half the day rate), and over 12 hours adds a half day. The pay is never shown to producers, clients or crew. Each position can also have a <strong className="text-white font-semibold">client charge</strong>, set on its own terms, which hire quotes, crew jobs, the staffing coster and the client rate card use.{canEdit ? "" : " Admins, and staff who can edit production settings, change it."}</p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Show" className="flex gap-1">
          {FILTERS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className="px-3 py-1 rounded text-xs font-semibold border" style={{ borderColor: "var(--psg-card-border)", backgroundColor: filter === k ? "var(--psg-blue)" : "transparent", color: filter === k ? "#fff" : "var(--psg-muted)" }}>
              {label}{k === "crew" ? ` (${crewRows.length})` : k === "freelancer" ? ` (${freeRows.length})` : ""}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs" style={muted}>
          <span>Crew overnight uplift (23:00–08:00):</span>
          {up == null ? (
            <>
              <span className="text-white font-semibold">{uplift ? `+${gbp(uplift)} an hour` : "not set"}</span>
              {canEdit && <button onClick={() => setUp(String(uplift || ""))} className="text-blue-400 hover:text-blue-300">Change</button>}
            </>
          ) : (
            <>
              <input aria-label="Overnight uplift £ an hour" value={up} inputMode="decimal" onChange={e => setUp(e.target.value)} placeholder="£ an hour" className="w-20 rounded px-2 py-1 text-sm text-white border" style={field} />
              <button onClick={saveUplift} disabled={busy} className="text-white px-2 py-1 rounded text-xs font-semibold" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
              <button onClick={() => setUp(null)} style={muted}>Cancel</button>
            </>
          )}
        </div>
      </div>

      {!rows && (rates.filter(r => shows(r.workerType)).length === 0 ? <p className="text-sm m-0" style={muted}>No {filter === "crew" ? "crew " : filter === "freelancer" ? "freelancer " : ""}rates yet.</p> : (
        <div className="space-y-4">
          {shows("crew") && crewRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="text-left text-xs font-semibold uppercase tracking-wider pb-1" style={muted}>Crew · by the hour</caption>
                <thead><tr className="text-left text-xs" style={muted}><th className="py-1 pr-3 font-semibold">Position</th><th className="pr-3 font-semibold">Hour</th><th className="pr-3 font-semibold">Minimum call</th><th className="pr-3 font-semibold">Client charge</th><th className="font-semibold">Notes</th></tr></thead>
                <tbody>
                  {crewRows.map(r => (
                    <tr key={r.position} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-2 pr-3 text-white font-medium">{r.position}</td>
                      <td className="pr-3 text-white">{gbp(r.hourRate)}</td>
                      <td className="pr-3 text-white">{r.minHours != null ? `${r.minHours} hrs` : "—"}</td>
                      <td className="pr-3"><ChargeCell r={r} /></td>
                      <td className="text-xs" style={muted}>{r.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {shows("freelancer") && freeRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="text-left text-xs font-semibold uppercase tracking-wider pb-1" style={muted}>Freelancers · by the day</caption>
                <thead><tr className="text-left text-xs" style={muted}><th className="py-1 pr-3 font-semibold">Position</th><th className="pr-3 font-semibold">Day (to 12 hrs)</th><th className="pr-3 font-semibold">Half day (6 hrs or less)</th><th className="pr-3 font-semibold">Client charge</th><th className="font-semibold">Notes</th></tr></thead>
                <tbody>
                  {freeRows.map(r => (
                    <tr key={r.position} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-2 pr-3 text-white font-medium">{r.position}</td>
                      <td className="pr-3 text-white">{gbp(r.dayRate)}</td>
                      <td className="pr-3">{r.halfDayRate == null ? <span style={muted}>{gbp(Math.round(r.dayRate * 50) / 100)}</span> : <span className="text-white">{gbp(r.halfDayRate)}</span>}</td>
                      <td className="pr-3"><ChargeCell r={r} /></td>
                      <td className="text-xs" style={muted}>{r.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}

      {rows && (
        <div className="space-y-3">
          {rows.filter(r => shows(r.workerType)).map(r => (
            <div key={r.key} className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="flex flex-wrap gap-2 items-end">
                <label className="block text-xs flex-1 min-w-[12rem]" style={muted}>Position
                  <input aria-label="Position" value={r.position} maxLength={80} onChange={e => set(r.key, { position: e.target.value })} placeholder={r.workerType === "crew" ? "e.g. Stage Crew" : "e.g. Production Carpenter"} className={inp} style={field} />
                </label>
                <label className="block text-xs" style={muted}>Paid as
                  <select aria-label={`Crew or freelancer for ${r.position || "this position"}`} value={r.workerType} onChange={e => set(r.key, { workerType: e.target.value as Edit["workerType"] })} className={inp} style={field}>
                    <option value="crew">Crew (by the hour)</option>
                    <option value="freelancer">Freelancer (by the day)</option>
                  </select>
                </label>
                <button type="button" onClick={() => setRows(rs => rs!.filter(x => x.key !== r.key))} className="text-xs text-red-400 hover:text-red-300 pb-2">Remove</button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {r.workerType === "crew" ? (<>
                  {num(r, "hourRate", "Hour £", "")}
                  {num(r, "minHours", "Minimum call (hrs)", "e.g. 4")}
                </>) : (<>
                  {num(r, "dayRate", "Day £ (to 12 hrs)", "")}
                  {num(r, "halfDayRate", "Half day £ (6 hrs or less)", "half")}
                </>)}
              </div>
              <input aria-label={`Notes for ${r.position || "this position"}`} value={r.notes} maxLength={300} onChange={e => set(r.key, { notes: e.target.value })} placeholder="Notes (internal)" className={inp} style={field} />
              <fieldset className="rounded border p-2 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
                <legend className="text-xs font-semibold px-1" style={muted}>Client charge (for quotes; can differ from how they&apos;re paid)</legend>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  <label className="block text-xs min-w-0" style={muted}>Charged
                    <select aria-label={`How the client is charged for ${r.position || "this position"}`} value={r.chargeUnit || (r.workerType === "crew" ? "hour" : "day")} onChange={e => set(r.key, { chargeUnit: e.target.value as ChargeUnit })} className={inp} style={field}>
                      <option value="hour">By the hour</option><option value="day">By the day</option><option value="job">For the job</option>
                    </select>
                  </label>
                  {num(r, "chargeRate", "Charge £", "none")}
                  {(r.chargeUnit || (r.workerType === "crew" ? "hour" : "day")) === "day" && num(r, "chargeHalfDayRate", "Half day £", "half")}
                  {num(r, "chargeHours", "Usual hours", "e.g. 10")}
                </div>
                <input aria-label={`Rate card note for ${r.position || "this position"}`} value={r.clientNotes} maxLength={300} onChange={e => set(r.key, { clientNotes: e.target.value })} placeholder="Note clients see on the rate card, e.g. 10-hour day" className={inp} style={field} />
                <label className="flex gap-2 items-center text-xs" style={muted}><input type="checkbox" checked={r.onRateCard} onChange={e => set(r.key, { onRateCard: e.target.checked })} /> Show the charge on the rate card clients see (never the pay)</label>
              </fieldset>
            </div>
          ))}
          <div className="flex gap-4">
            {filter !== "freelancer" && <button type="button" onClick={() => setRows(rs => [...rs!, toEdit(undefined, "crew")])} className="text-sm font-semibold" style={{ color: "#93c5fd" }}>+ Crew position</button>}
            {filter !== "crew" && <button type="button" onClick={() => setRows(rs => [...rs!, toEdit(undefined, "freelancer")])} className="text-sm font-semibold" style={{ color: "#93c5fd" }}>+ Freelancer position</button>}
          </div>
        </div>
      )}
    </section>
  );
}

export default function RatesView({ initial }: { initial: RatesData | null }) {
  const h = useCrewHref(); // crewing links stay inside the Rentals & Crew space
  const [data, setData] = useState(initial);
  if (!data) return <main className="p-6"><h1 className="text-2xl font-bold text-white">Rates and IR35</h1><p style={muted}>Only PSG staff can see rates.</p></main>;
  const todo = data.ir35.filter(x => x.state !== "current").length;

  return (
    <main className="p-4 sm:p-6 space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs m-0"><Link href={h("/crew")} className="text-blue-400 hover:text-blue-300">Crew</Link></p>
          <h1 className="text-2xl font-bold text-white m-0">Rates and IR35</h1>
          <p className="text-sm m-0" style={muted}>What PSG pays crew and freelancers, and what clients are charged. Rates fill in bookings; actual shifts will feed crew pay and reports.</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <div className="space-y-5 min-w-0">
          <RateCard rates={data.rates} canEdit={data.canEdit} uplift={data.uplift ?? 0} onSaved={rates => setData(d => d && { ...d, rates })} onUplift={uplift => setData(d => d && { ...d, uplift })} />
          {data.safe && <SafeWorking safe={data.safe} canEdit={data.canEdit} onSaved={safe => setData(d => d && { ...d, safe })} />}
          {data.briefing != null && <Briefing text={data.briefing} canEdit={data.canEdit} onSaved={briefing => setData(d => d && { ...d, briefing })} />}

          <section aria-label="Own rates" className="rounded-lg border p-4 space-y-2" style={card}>
            <h2 className="text-white font-semibold m-0">Own rates</h2>
            <p className="text-xs m-0" style={muted}>People paid differently from their role. Set them on each person&apos;s profile; they come before the rate card.</p>
            {data.ownRates.length === 0 ? <p className="text-sm m-0" style={muted}>Nobody has their own rate.</p> : (
              <ul className="text-sm space-y-1 m-0 p-0 list-none">
                {data.ownRates.map(r => (
                  <li key={r.id} className="flex flex-wrap gap-x-2">
                    <Link href={h(`/crew/${r.crewId}#rates`)} className="text-white font-medium hover:underline">{r.name}</Link>
                    <span style={muted}>{r.position ?? "any role"}{r.dayRate ? ` · ${gbp(r.dayRate)} a day` : ""}{r.hourRate != null ? ` · ${gbp(r.hourRate)} an hour` : ""}{r.notes ? ` · ${r.notes}` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Mileage" className="rounded-lg border p-4" style={card}>
            <h2 className="text-white font-semibold m-0">Mileage</h2>
            <p className="text-sm m-0 mt-1" style={muted}><span className="text-white">{Math.round(data.mileRate * 100)}p a mile</span>, claimed on crew expenses. Admins change it on the <Link href={h("/crew-expenses")} className="text-blue-400 hover:text-blue-300">Crew expenses</Link> page.</p>
          </section>
        </div>

        <section aria-label="IR35" className="rounded-lg border p-4 space-y-3 min-w-0" style={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-white font-semibold m-0">IR35 status per freelancer {todo > 0 && <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-yellow-900/60 text-yellow-300">{todo} to do</span>}</h2>
            <a href={IR35_CSV} download className="text-sm text-blue-400 hover:text-blue-300">Export for the accountant (CSV)</a>
          </div>
          <p className="text-xs m-0" style={muted}>Record each freelancer&apos;s status and the factors on their profile. Reviews are due every 12 months; the Crew area is reminded 60 and 30 days before and on the day. Crew are paid by self-billing, so aren&apos;t listed.</p>
          {data.ir35.length === 0 ? <p className="text-sm m-0" style={muted}>No freelancers in the directory.</p> : (
            <ul className="divide-y m-0 p-0 list-none" style={{ borderColor: "var(--psg-card-border)" }}>
              {data.ir35.map(x => (
                <li key={x.id} className="py-2 flex items-center justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <Link href={h(`/crew/${x.id}#ir35`)} className="text-white font-medium hover:underline">{x.name}</Link>
                    <p className="text-xs m-0" style={muted}>{x.status === "outside" ? "Outside" : x.status === "inside" ? "Inside" : "Not assessed"}{x.reviewedAt ? ` · assessed ${fmtDate(x.reviewedAt)}` : ""}{x.reviewDue ? ` · review by ${fmtDate(x.reviewDue)}` : ""}</p>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded ${PILL[x.state]}`}>{x.stateLabel}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <SelfBilling />
    </main>
  );
}
