"use client";

// Replacing TeamTrack, stage 2a (7 Dec 2026): the list of crew bookings and a new one, started blank,
// from a template, a copy of a past booking, a show's signed-off staffing coster or a confirmed hire's
// crew lines.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fmtDate } from "@/lib/format";
import { PLAN_STATUS, type PlanStatus } from "@/lib/crewPlanCore";
import { useCrewHref } from "@/components/CrewBase";
import { londonToday } from "@/lib/today";

type Row = {
  id: number; name: string; status: PlanStatus; number: string | null; firstDay: string | null; lastDay: string | null;
  production: { id: number; name: string } | null; hire: { id: number; number: string; title: string } | null;
  venue: { name: string; city: string | null } | null; venueText: string | null; pm: { name: string | null } | null;
  summary: { shifts: number; peak: number }; warnings: number;
};
export type BookingsData = { plans: Row[]; templates: { id: number; name: string; days: number; roles: number }[]; canEdit: boolean };
type Options = { costers: { id: number; label: string }[]; hires: { id: number; label: string; status: string }[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const inp = "w-full min-w-0 rounded px-3 py-2 text-sm text-white border";
export const STATUS_CHIP: Record<PlanStatus, string> = { quote: "bg-white/10 text-gray-200", pencil: "bg-yellow-900/50 text-yellow-300", confirmed: "bg-green-900/50 text-green-300", cancelled: "bg-red-900/40 text-red-300" };
const FROM = { blank: "Blank", template: "A template", copy: "A copy of a past booking", coster: "A show's signed-off staffing coster", hire: "A confirmed hire's crew lines" } as const;
type From = keyof typeof FROM;
const today = () => londonToday();

function NewBooking({ data, onClose }: { data: BookingsData; onClose: () => void }) {
  const h = useCrewHref(); // crewing links stay inside the Rentals & Crew space
  const router = useRouter();
  const [from, setFrom] = useState<From>("blank");
  const [name, setName] = useState("");
  const [start, setStart] = useState(today());
  const [sourceId, setSourceId] = useState("");
  const [opts, setOpts] = useState<Options | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/crew/plans/options").then(r => (r.ok ? r.json() : null)).then(setOpts).catch(() => {}); }, []);

  const sources = from === "template" ? data.templates.map(t => ({ id: t.id, label: `${t.name} · ${t.days} days, ${t.roles} roles` }))
    : from === "copy" ? data.plans.map(p => ({ id: p.id, label: `${p.name}${p.firstDay ? ` · ${fmtDate(p.firstDay)}` : ""}` }))
      : from === "coster" ? opts?.costers ?? [] : from === "hire" ? (opts?.hires ?? []).filter(h => h.status !== "quote") : [];
  const needsDate = from === "blank" || from === "template" || from === "copy";

  async function make() {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/crew/plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from, name, start, sourceId: sourceId ? Number(sourceId) : undefined }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't work."); return; }
      router.push(h(`/crew/bookings/${d.id}`));
    } catch { setError("Couldn't reach the Hub. Try again."); }
    finally { setBusy(false); }
  }

  return (
    <section aria-label="New booking" className="rounded-lg border p-4 space-y-3" style={card}>
      <h2 className="text-white font-semibold m-0">New booking</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs" style={muted}>Start from
          <select value={from} onChange={e => { setFrom(e.target.value as From); setSourceId(""); }} className={inp} style={field}>
            {Object.entries(FROM).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {from !== "blank" && (
          <label className="block text-xs" style={muted}>Which
            <select value={sourceId} onChange={e => setSourceId(e.target.value)} className={inp} style={field}>
              <option value="">{sources.length ? "Pick one" : from === "template" ? "No templates yet" : "Nothing to start from"}</option>
              {sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        )}
        <label className="block text-xs" style={muted}>Name {from === "coster" || from === "hire" ? "(blank: from the show or hire)" : ""}
          <input value={name} maxLength={120} onChange={e => setName(e.target.value)} placeholder="e.g. Curious Incident – Leeds get-in" className={inp} style={field} />
        </label>
        {needsDate && (
          <label className="block text-xs" style={muted}>First day
            <input type="date" value={start} onChange={e => setStart(e.target.value)} className={inp} style={field} />
          </label>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}
      <div className="flex gap-3 items-center">
        <button onClick={make} disabled={busy} className="text-white px-4 py-2 rounded text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Making…" : "Build the job"}</button>
        <button onClick={onClose} className="text-sm" style={muted}>Cancel</button>
      </div>
    </section>
  );
}

export default function BookingsView({ initial }: { initial: BookingsData | null }) {
  const h = useCrewHref(); // crewing links stay inside the Rentals & Crew space
  const [adding, setAdding] = useState(false);
  const [show, setShow] = useState<"current" | "all">("current");
  if (!initial) return <div className="p-6"><h1 className="text-2xl font-bold text-white">Crew bookings</h1><p style={muted}>You don&apos;t have the Crew area.</p></div>;
  const t = today();
  const rows = initial.plans.filter(p => show === "all" || (p.status !== "cancelled" && (!p.lastDay || p.lastDay >= t)));

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs m-0"><Link href={h("/crew")} className="text-blue-400 hover:text-blue-300">Crew</Link></p>
          <h1 className="text-2xl font-bold text-white m-0">Bookings</h1>
          <p className="text-sm m-0" style={muted}>Plan each job&apos;s crew day by day, then pick people and send.</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
        <Link href={h("/crew/bookings/grid")} className="px-4 py-2 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>Crew grid</Link>
        {initial.canEdit && !adding && <button onClick={() => setAdding(true)} className="text-white px-4 py-2 rounded text-sm font-semibold" style={{ backgroundColor: "var(--psg-blue)" }}>+ Build a job</button>}
        </div>
      </div>
      {adding && <NewBooking data={initial} onClose={() => setAdding(false)} />}

      <div className="flex gap-2 text-sm" role="tablist">
        {(["current", "all"] as const).map(k => (
          <button key={k} role="tab" aria-selected={show === k} onClick={() => setShow(k)} className={`px-3 py-1 rounded ${show === k ? "text-white" : ""}`} style={show === k ? { backgroundColor: "var(--psg-card-bg)" } : muted}>{k === "current" ? "Coming up" : "All, including past and cancelled"}</button>
        ))}
      </div>

      {rows.length === 0 ? <p className="text-sm" style={muted}>No bookings{show === "current" ? " coming up" : ""}.</p> : (
        <ul className="space-y-2 m-0 p-0 list-none">
          {rows.map(p => (
            <li key={p.id}>
              <Link href={h(`/crew/bookings/${p.id}`)} className="block rounded-lg border p-3 hover:opacity-90" style={card}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-white font-semibold">{p.name} {p.number && <span className="font-normal text-sm" style={muted}>· {p.number}</span>}</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${STATUS_CHIP[p.status]}`}>{PLAN_STATUS[p.status]}</span>
                </div>
                <p className="text-xs m-0 mt-1" style={muted}>
                  {p.firstDay ? (p.firstDay === p.lastDay ? fmtDate(p.firstDay) : `${fmtDate(p.firstDay)} to ${fmtDate(p.lastDay)}`) : "No dates"}
                  {p.venue ? ` · ${p.venue.name}${p.venue.city ? `, ${p.venue.city}` : ""}` : p.venueText ? ` · ${p.venueText}` : ""}
                  {` · ${p.summary.shifts} shifts, ${p.summary.peak} at peak`}{p.pm?.name ? ` · PM ${p.pm.name}` : ""}
                  {p.warnings > 0 && <span className="text-yellow-300"> · {p.warnings} {p.warnings === 1 ? "check" : "checks"}</span>}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {initial.templates.length > 0 && (
        <section aria-label="Templates" className="rounded-lg border p-4 space-y-2" style={card}>
          <h2 className="text-white font-semibold m-0">Templates</h2>
          <ul className="text-sm m-0 p-0 list-none space-y-1">
            {initial.templates.map(t => <li key={t.id}><Link href={h(`/crew/bookings/${t.id}`)} className="text-white hover:underline">{t.name}</Link> <span style={muted}>· {t.days} days, {t.roles} roles</span></li>)}
          </ul>
          <p className="text-xs m-0" style={muted}>Save any booking as a template from its page; start a new booking from one above.</p>
        </section>
      )}
    </div>
  );
}
