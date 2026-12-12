"use client";

// Replacing TeamTrack, stage 2a (7 Dec 2026): build a job. Step 1, the job details (show, hire or build,
// venue, company, PM, status; the job number comes from what it's linked to). Step 2, the crew plan:
// roles down the side, days across (it scrolls sideways), each cell a headcount with call and finish
// times; click a cell for night or split shifts, notes and kit. The summary on the right updates as you
// go, with warnings (never blocks) for short rest and long days. Steps 3 and 4, picking people and
// sending (stage 2b), are in PickPeople.tsx.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fmtDate } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import { positionKey } from "@/lib/crewBooking";
import {
  addDays, cellKey, isNight, newPlanId, planChecks, planSummary, shiftHours, CREW_CHIEF, DAY_LABELS, HALF_DAY_HOURS, PLAN_STATUS, ROLE_TYPES, MAX_HEADCOUNT,
  type Cell, type PlanContent, type PlanStatus, type RoleRate, type RoleType,
} from "@/lib/crewPlanCore";
import type { SafeRules } from "@/lib/crewPayRules";
import { STATUS_CHIP } from "../BookingsView";
import PickPeople from "./PickPeople";
import RateCrew from "./RateCrew";
import Accommodation from "./Accommodation";
import WorkedTimes from "./WorkedTimes";
import { RoleSkillBadge, RoleSkillFields } from "@/components/RoleSkill";
import { useCrewHref } from "@/components/CrewBase";
import { londonToday } from "@/lib/today";

type Ref = { id: number; name: string } | null;
type Plan = {
  id: number; name: string; status: PlanStatus; isTemplate: boolean; number: string | null;
  production: Ref; hire: { id: number; number: string; title: string } | null; job: { id: number; number: string; title: string } | null;
  venue: { id: number; name: string; city: string | null } | null; venueText: string | null; entity: { id: number; name: string; shortName: string | null } | null; pm: { id: number; name: string | null } | null;
  notes: string | null; wear: string | null; briefing?: string | null; quoted: number | null; startedFrom: string | null; quoteGaps?: { role: string; date: string | null }[]; content: PlanContent; updatedAt: string; updatedBy: string | null;
};
export type PlanData = { plan: Plan; rates: Record<string, RoleRate>; uplift?: number; safe?: SafeRules; standardBriefing?: string; canEdit: boolean; feesUnpaid?: "unflagged" | "with_finance" | "invoiced" | null };
type Options = {
  productions: { id: number; name: string }[]; hires: { id: number; label: string }[]; jobs: { id: number; number: string; title: string }[];
  venues: { id: number; name: string; city: string | null }[]; entities: { id: number; name: string; shortName: string | null }[]; pms: { id: number; name: string | null }[];
};
type Details = { name: string; status: PlanStatus; link: string; venueId: string; venueText: string; entityId: string; pmId: string; quoted: string; wear: string; notes: string; briefing: string };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const inp = "w-full min-w-0 rounded px-2 py-1.5 text-sm text-white border";
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const BLANK_CELL: Cell = { count: 1, call: null, end: null, split: null, notes: null, kit: null };
const dayHead = (d: { date: string | null; label: string }, i: number) => (d.date ? new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : `Day ${i + 1}`);

function detailsOf(p: Plan): Details {
  return {
    name: p.name, status: p.status, link: p.production ? `p:${p.production.id}` : p.hire ? `h:${p.hire.id}` : p.job ? `j:${p.job.id}` : "",
    venueId: p.venue ? String(p.venue.id) : "", venueText: p.venueText ?? "", entityId: p.entity ? String(p.entity.id) : "", pmId: p.pm ? String(p.pm.id) : "",
    quoted: p.quoted == null ? "" : String(p.quoted), wear: p.wear ?? "", notes: p.notes ?? "", briefing: p.briefing ?? "",
  };
}

function Steps({ template }: { template: boolean }) {
  const steps = template ? ["Template details", "Crew plan"] : ["Job details", "Crew plan", "Pick people", "Send", "Worked times"];
  return (
    <ol className="flex flex-wrap gap-x-5 gap-y-2 m-0 p-0 list-none text-sm" aria-label="Steps">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2 text-white">
          <span className="w-6 h-6 rounded-full border flex items-center justify-center text-xs" style={{ borderColor: "#93c5fd" }}>{i + 1}</span>{i >= 2 ? <a href={s === "Worked times" ? "#times" : "#people"} className="hover:underline">{s}</a> : s}
        </li>
      ))}
    </ol>
  );
}

export default function BuildJob({ initial }: { initial: PlanData }) {
  const h = useCrewHref(); // crewing links stay inside the Rentals & Crew space
  const router = useRouter();
  const [plan, setPlan] = useState(initial.plan);
  const [content, setContent] = useState<PlanContent>(initial.plan.content);
  const [d, setD] = useState<Details>(detailsOf(initial.plan));
  const [opts, setOpts] = useState<Options | null>(null);
  const [sel, setSel] = useState<{ roleId: string; dayId: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const edit = initial.canEdit;
  const tpl = plan.isTemplate;

  useEffect(() => { if (!tpl) fetch("/api/crew/plans/options").then(r => (r.ok ? r.json() : null)).then(setOpts).catch(() => {}); }, [tpl]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const rateFor = (role: string) => initial.rates[positionKey(role)] ?? null;
  const quoted = d.quoted.trim() === "" ? null : Number(d.quoted);
  const summary = useMemo(() => planSummary(content, role => initial.rates[positionKey(role)] ?? null, Number.isFinite(quoted) ? quoted : null, initial.uplift ?? 0, initial.safe), [content, initial.rates, initial.uplift, initial.safe, quoted]);
  const checks = useMemo(() => planChecks(content, initial.safe), [content, initial.safe]);
  const warnAt = new Set(checks.map(c => cellKey(c.roleId, c.dayId)));

  const change = (next: PlanContent) => { setContent(next); setDirty(true); setSaved(""); };
  const setDet = (patch: Partial<Details>) => { setD(x => ({ ...x, ...patch })); setDirty(true); setSaved(""); };
  const setCell = (roleId: string, dayId: string, c: Cell | null) => {
    const cells = { ...content.cells };
    if (c && c.count > 0) cells[cellKey(roleId, dayId)] = c; else delete cells[cellKey(roleId, dayId)];
    change({ ...content, cells });
  };
  const bump = (roleId: string, dayId: string, by: number) => {
    const c = content.cells[cellKey(roleId, dayId)];
    const prevDay = content.days[content.days.findIndex(x => x.id === dayId) - 1];
    const left = prevDay ? content.cells[cellKey(roleId, prevDay.id)] : null; // a new cell takes the day before's times
    if (!c) { if (by > 0) setCell(roleId, dayId, { ...BLANK_CELL, call: left?.call ?? null, end: left?.end ?? null }); return; }
    setCell(roleId, dayId, { ...c, count: Math.min(MAX_HEADCOUNT, c.count + by) });
  };

  function addDay() {
    const last = content.days[content.days.length - 1];
    const date = tpl ? null : last?.date ? addDays(last.date, 1) : londonToday();
    change({ ...content, days: [...content.days, { id: newPlanId(), date, label: "" }] });
  }
  function addRole() {
    change({ ...content, roles: [...content.roles, { id: newPlanId(), role: "", type: "freelancer", kit: null }] });
  }
  /** A crew chief is optional (8 Dec 2026): added at the top only on a job that needs one. */
  const hasChief = content.roles.some(r => r.role.toLowerCase() === CREW_CHIEF.toLowerCase());
  function addChief() {
    if (!hasChief) change({ ...content, roles: [{ id: newPlanId(), role: CREW_CHIEF, type: "crew", kit: null }, ...content.roles] });
  }
  async function removeDay(id: string) {
    if (content.days.length === 1) return;
    const used = content.roles.some(r => content.cells[cellKey(r.id, id)]);
    if (used && !(await confirmDialog("Take this day off the plan? Its shifts go too.", { danger: true, confirmLabel: "Remove day" }))) return;
    const cells = Object.fromEntries(Object.entries(content.cells).filter(([k]) => !k.endsWith(`:${id}`)));
    change({ ...content, days: content.days.filter(x => x.id !== id), cells });
    if (sel?.dayId === id) setSel(null);
  }
  async function removeRole(id: string) {
    const used = content.days.some(x => content.cells[cellKey(id, x.id)]);
    if (used && !(await confirmDialog("Take this role off the plan? Its shifts go too.", { danger: true, confirmLabel: "Remove role" }))) return;
    const cells = Object.fromEntries(Object.entries(content.cells).filter(([k]) => !k.startsWith(`${id}:`)));
    change({ ...content, roles: content.roles.filter(x => x.id !== id), cells });
    if (sel?.roleId === id) setSel(null);
  }
  function quick(kind: "night" | "split") {
    if (!sel) return;
    const c = content.cells[cellKey(sel.roleId, sel.dayId)] ?? BLANK_CELL;
    if (kind === "night") setCell(sel.roleId, sel.dayId, { ...c, call: "22:00", end: "06:00", split: null });
    else setCell(sel.roleId, sel.dayId, { ...c, call: c.call ?? "08:00", end: c.end ?? "12:00", split: c.split ?? { call: "18:00", end: "23:00" } });
  }

  async function save() {
    setBusy(true); setError(""); setSaved("");
    const [kind, lid] = d.link.split(":");
    const body: Record<string, unknown> = { name: d.name, notes: d.notes, wear: d.wear, briefing: d.briefing, content };
    if (!tpl) Object.assign(body, {
      status: d.status, venueId: d.venueId || null, venueText: d.venueText, entityId: d.entityId || null, pmId: d.pmId || null, quoted: d.quoted,
      productionId: kind === "p" ? lid : null, hireId: kind === "h" ? lid : null, jobId: kind === "j" ? lid : null,
    });
    try {
      const r = await fetch(`/api/crew/plans/${plan.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) { setError(x.error ?? "That didn't save."); return; }
      if (x.plan) { setPlan(x.plan); setContent(x.plan.content); setD(detailsOf(x.plan)); }
      setDirty(false); setSaved(x.error ?? "Saved");
    } catch { setError("Couldn't reach the Hub. Your changes are still here; try again."); }
    finally { setBusy(false); }
  }
  const saveTemplate = () => setTplOpen(true);
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  async function makeTemplate() {
    setError("");
    const r = await fetch(`/api/crew/plans/${plan.id}/template`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: tplName }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { setError(x.error ?? "That didn't save."); return; }
    setTplOpen(false); setTplName(""); setSaved(`Saved as the template "${tplName.trim()}"`);
  }
  async function remove() {
    if (!(await confirmDialog(`Delete ${tpl ? "the template" : "the booking"} "${plan.name}"? This can't be undone.`, { danger: true, confirmLabel: "Delete" }))) return;
    const r = await fetch(`/api/crew/plans/${plan.id}`, { method: "DELETE" });
    if (r.ok) { setDirty(false); router.push(h("/crew/bookings")); } else setError("That didn't delete.");
  }

  const s = sel ? content.cells[cellKey(sel.roleId, sel.dayId)] : null;
  const sRole = sel ? content.roles.find(r => r.id === sel.roleId) : null;
  const sDayI = sel ? content.days.findIndex(x => x.id === sel.dayId) : -1;
  const margin = summary.quoted ? Math.round(((summary.quoted - summary.cost) / summary.quoted) * 100) : null;
  const cardMargin = summary.charge ? Math.round(((summary.charge - summary.cost) / summary.charge) * 100) : null;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs m-0"><Link href={h("/crew/bookings")} className="text-blue-400 hover:text-blue-300">Bookings</Link></p>
          <h1 className="text-2xl font-bold text-white m-0">{tpl ? "Template" : "Build a job"} <span className="text-base font-normal" style={muted}>{plan.name}{plan.number ? ` · ${plan.number}` : ""}</span></h1>
          {!tpl && <span className={`inline-block mt-1 text-xs px-2 py-0.5 rounded ${STATUS_CHIP[plan.status]}`}>{PLAN_STATUS[plan.status]}</span>}
        </div>
        {edit && (
          <div className="flex flex-wrap gap-2 items-center">
            {saved && <span className="text-sm text-green-300" role="status">{saved}</span>}
            {!tpl && <button onClick={saveTemplate} className="px-3 py-2 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>Save as template</button>}
            <button onClick={save} disabled={busy || !dirty} className="px-4 py-2 rounded text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : dirty ? "Save" : "Saved"}</button>
          </div>
        )}
      </div>
      <Steps template={tpl} />
      {plan.startedFrom && <p className="rounded border px-3 py-2 text-sm m-0" style={card}><strong className="text-white">Started from:</strong> <span style={muted}>{plan.startedFrom}</span></p>}
      {plan.hire && <p className="text-xs m-0" style={muted}>Its days, crew, numbers and times follow crew quote {plan.hire.number}: change them on the quote and they come over here. People only hear when you press Send.</p>}
      {initial.feesUnpaid && (
        <p role="status" className="rounded px-3 py-2 text-sm m-0" style={{ backgroundColor: "rgba(251,191,36,0.12)", color: "#fde68a" }}>
          Fees not paid yet: the client pays before the job. {initial.feesUnpaid === "unflagged" ? "They haven't gone to Finance: press Flag fees to invoice on the crew quote." : initial.feesUnpaid === "with_finance" ? "They're with Finance to invoice." : "Invoiced, waiting for the client to pay."} You can still send crew.
        </p>
      )}
      {!!plan.quoteGaps?.length && (
        <p role="alert" className="rounded px-3 py-2 text-sm m-0" style={{ backgroundColor: "rgba(251,191,36,0.12)", color: "#fde68a" }}>
          The quote no longer has {plan.quoteGaps.map(g => `${g.role}${g.date ? ` on ${new Date(`${g.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}`).join(", ")}, but people are still on {plan.quoteGaps.length === 1 ? "it" : "them"}. Release them here, or put {plan.quoteGaps.length === 1 ? "it" : "them"} back on the quote.
        </p>
      )}
      {tplOpen && (
        <div className="rounded border p-3 flex flex-wrap gap-2 items-end" style={card}>
          <label className="block text-xs flex-1 min-w-[12rem]" style={muted}>Template name<input autoFocus value={tplName} maxLength={120} onChange={e => setTplName(e.target.value)} placeholder="e.g. Tour get-in and get-out" className={inp} style={field} /></label>
          <button onClick={makeTemplate} className="px-3 py-2 rounded text-sm text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save template</button>
          <button onClick={() => setTplOpen(false)} className="text-sm" style={muted}>Cancel</button>
          <p className="w-full text-xs m-0" style={muted}>Keeps the roles, day labels, times, notes and kit; not the dates, links or people.</p>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}

      <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)_270px] items-start">
        {/* Step 1: job details */}
        <section aria-label="Job details" className="rounded-lg border p-4 space-y-3" style={card}>
          <h2 className="text-white font-semibold m-0">{tpl ? "Template" : "Job details"}</h2>
          <label className="block text-xs" style={muted}>Name<input value={d.name} disabled={!edit} maxLength={120} onChange={e => setDet({ name: e.target.value })} className={inp} style={field} /></label>
          {!tpl && (
            <>
              <label className="block text-xs" style={muted}>Production, hire or build
                <select value={d.link} disabled={!edit} onChange={e => setDet({ link: e.target.value })} className={inp} style={field}>
                  <option value="">None</option>
                  {plan.production && !opts?.productions.some(x => x.id === plan.production!.id) && <option value={`p:${plan.production.id}`}>{plan.production.name}</option>}
                  {opts && <optgroup label="Shows">{opts.productions.map(x => <option key={x.id} value={`p:${x.id}`}>{x.name}</option>)}</optgroup>}
                  {opts && <optgroup label="Hires">{opts.hires.map(x => <option key={x.id} value={`h:${x.id}`}>{x.label}</option>)}</optgroup>}
                  {opts && <optgroup label="Builds and jobs">{opts.jobs.map(x => <option key={x.id} value={`j:${x.id}`}>{x.number} {x.title}</option>)}</optgroup>}
                </select>
              </label>
              <label className="block text-xs" style={muted}>Venue (from Venues)
                <select value={d.venueId} disabled={!edit} onChange={e => setDet({ venueId: e.target.value })} className={inp} style={field}>
                  <option value="">Not in Venues</option>
                  {plan.venue && !opts?.venues.some(x => x.id === plan.venue!.id) && <option value={plan.venue.id}>{plan.venue.name}</option>}
                  {opts?.venues.map(x => <option key={x.id} value={x.id}>{x.name}{x.city ? `, ${x.city}` : ""}</option>)}
                </select>
              </label>
              {!d.venueId && <label className="block text-xs" style={muted}>Or where<input value={d.venueText} disabled={!edit} maxLength={200} onChange={e => setDet({ venueText: e.target.value })} placeholder="e.g. TWS workshop, Bay 2" className={inp} style={field} /></label>}
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs" style={muted}>Company
                  <select value={d.entityId} disabled={!edit} onChange={e => setDet({ entityId: e.target.value })} className={inp} style={field}>
                    <option value="">From the link</option>
                    {opts?.entities.map(x => <option key={x.id} value={x.id}>{x.shortName ?? x.name}</option>)}
                  </select>
                </label>
                <label className="block text-xs" style={muted}>Status
                  <select value={d.status} disabled={!edit} onChange={e => setDet({ status: e.target.value as PlanStatus })} className={inp} style={field}>
                    {Object.entries(PLAN_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
              </div>
              <label className="block text-xs" style={muted}>PM
                <select value={d.pmId} disabled={!edit} onChange={e => setDet({ pmId: e.target.value })} className={inp} style={field}>
                  <option value="">Nobody yet</option>
                  {plan.pm && !opts?.pms.some(x => x.id === plan.pm!.id) && <option value={plan.pm.id}>{plan.pm.name}</option>}
                  {opts?.pms.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
              <p className="text-xs m-0" style={muted}>Job number: <span className="text-white">{plan.number ?? "comes from the show's job, hire or build once linked"}</span></p>
              <p className="text-xs m-0" style={muted}>Crew chief: only if the job needs one. Add the Crew Chief role below, then pick them in step 3.</p>
              <label className="block text-xs" style={muted}>Quoted for crew (£)<input value={d.quoted} disabled={!edit} inputMode="decimal" onChange={e => setDet({ quoted: e.target.value })} placeholder="To compare with the rate card" className={inp} style={field} /></label>
            </>
          )}
          <label className="block text-xs" style={muted}>What to wear<input value={d.wear} disabled={!edit} maxLength={2000} onChange={e => setDet({ wear: e.target.value })} placeholder="e.g. Blacks, steel toe caps" className={inp} style={field} /></label>
          <label className="block text-xs" style={muted}>Notes for the crew<textarea value={d.notes} disabled={!edit} rows={3} maxLength={2000} onChange={e => setDet({ notes: e.target.value })} className={inp} style={field} /></label>
          <label className="block text-xs" style={muted}>Briefing for this job<textarea value={d.briefing} disabled={!edit} rows={3} maxLength={4000} onChange={e => setDet({ briefing: e.target.value })} placeholder="e.g. Hard hats on stage during the fit-up; report to the stage door" className={inp} style={field} />
            <span className="block mt-0.5">Crew sign this every day before they can clock in, after the standard briefing{initial.standardBriefing ? "" : " (none written yet: add it under Crew › Rates and IR35)"}.</span></label>
          {initial.standardBriefing && <details className="text-xs" style={muted}><summary className="cursor-pointer">The standard briefing</summary><p className="whitespace-pre-wrap m-0 mt-1 text-white">{initial.standardBriefing}</p></details>}
          {edit && <button onClick={remove} className="text-xs text-red-400 hover:text-red-300">Delete {tpl ? "template" : "booking"}</button>}
          {plan.updatedBy && <p className="text-xs m-0" style={muted}>Last saved by {plan.updatedBy}, {fmtDate(plan.updatedAt)}</p>}
        </section>

        {/* Step 2: the crew plan */}
        <section aria-label="Crew plan" className="rounded-lg border p-4 space-y-3 min-w-0" style={card}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-white font-semibold m-0">Crew plan: roles × days</h2>
            <span className="text-xs" style={muted}>Click a cell for times, night or split shifts, notes and kit</span>
          </div>
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="border-separate" style={{ borderSpacing: 6 }}>
              <thead>
                <tr>
                  <th className="text-left text-xs font-semibold align-bottom min-w-[11rem]" style={muted}>Role</th>
                  {content.days.map((day, i) => (
                    <th key={day.id} className="text-center align-bottom min-w-[7.5rem]">
                      <div className="text-xs font-semibold text-yellow-300">{dayHead(day, i)}</div>
                      {edit ? (
                        <div className="flex items-center gap-1">
                          <input aria-label={`Label for ${dayHead(day, i)}`} list="plan-day-labels" value={day.label} maxLength={30} placeholder="Label" onChange={e => change({ ...content, days: content.days.map(x => (x.id === day.id ? { ...x, label: e.target.value } : x)) })} className="w-full min-w-0 rounded px-1 py-0.5 text-xs text-center text-yellow-200 border" style={field} />
                          {content.days.length > 1 && <button aria-label={`Remove ${dayHead(day, i)}`} onClick={() => removeDay(day.id)} className="text-xs" style={muted}>×</button>}
                        </div>
                      ) : <div className="text-xs text-yellow-200">{day.label}</div>}
                      {edit && !tpl && <input aria-label={`Date of day ${i + 1}`} type="date" value={day.date ?? ""} onChange={e => e.target.value && change({ ...content, days: content.days.map(x => (x.id === day.id ? { ...x, date: e.target.value } : x)).sort((a, b) => ((a.date ?? "") < (b.date ?? "") ? -1 : 1)) })} className="mt-1 w-full rounded px-1 py-0.5 text-[11px] text-white border" style={field} />}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {content.roles.map(r => {
                  const chief = r.role.toLowerCase() === CREW_CHIEF.toLowerCase();
                  const rate = rateFor(r.role);
                  return (
                    <tr key={r.id}>
                      <td className="align-top pr-1">
                        {edit && !chief ? (
                          <div className="space-y-1">
                            <input aria-label="Role" value={r.role} maxLength={80} list={`plan-positions-${r.type}`} placeholder={r.type === "crew" ? "e.g. Stage Crew" : "e.g. Production Carpenter"} onChange={e => { const v = e.target.value, hit = initial.rates[positionKey(v)]; const t = hit?.workerType === "crew" || hit?.workerType === "freelancer" ? (hit.workerType as RoleType) : null; change({ ...content, roles: content.roles.map(x => (x.id === r.id ? { ...x, role: v, ...(t && x.type !== "staff" ? { type: t } : {}) } : x)) }); }} className="w-full rounded px-2 py-1 text-sm text-white font-semibold border" style={field} />
                            <div className="flex items-center gap-2">
                              <select aria-label={`Type for ${r.role || "this role"}`} value={r.type} onChange={e => change({ ...content, roles: content.roles.map(x => (x.id === r.id ? { ...x, type: e.target.value as RoleType } : x)) })} className="rounded px-1 py-0.5 text-xs text-white border" style={field}>
                                {Object.entries(ROLE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                              </select>
                              <button aria-label={`Remove ${r.role || "this role"}`} onClick={() => removeRole(r.id)} className="text-xs" style={muted}>Remove</button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-sm text-white font-semibold">{r.role}</div>
                            {edit ? (
                              <div className="flex items-center gap-2">
                                <select aria-label={`Type for ${r.role}`} value={r.type} onChange={e => change({ ...content, roles: content.roles.map(x => (x.id === r.id ? { ...x, type: e.target.value as RoleType } : x)) })} className="rounded px-1 py-0.5 text-xs text-white border" style={field}>
                                  {Object.entries(ROLE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                                </select>
                                {chief && <button aria-label={`Remove ${r.role}`} onClick={() => removeRole(r.id)} className="text-xs" style={muted}>Remove</button>}
                              </div>
                            ) : <div className="text-xs" style={muted}>{ROLE_TYPES[r.type]}</div>}
                          </div>
                        )}
                        <RoleSkillBadge role={r} />
                        <div className="text-[11px] mt-0.5" style={muted}>{!rate ? (r.role ? "Not on the rate card" : "") : r.type === "crew" ? (rate.hourRate != null ? `${gbp(rate.hourRate)} an hour${rate.workerType === "freelancer" ? " (a freelancer position)" : ""}` : "No hourly rate: a freelancer position") : r.type === "freelancer" ? `${gbp(rate.dayRate)} a day${rate.workerType === "crew" ? " (a crew position)" : ""}` : `${gbp(rate.dayRate)} a day`}</div>
                      </td>
                      {content.days.map(day => {
                        const k = cellKey(r.id, day.id), c = content.cells[k];
                        const on = sel?.roleId === r.id && sel.dayId === day.id;
                        return (
                          <td key={day.id} className="align-top">
                            <div onClick={() => setSel({ roleId: r.id, dayId: day.id })} role="button" tabIndex={0} aria-label={`${r.role || "Role"}, ${day.label || day.date}: ${c ? `${c.count} people` : "nobody"}`} onKeyDown={e => { if (e.key === "Enter") setSel({ roleId: r.id, dayId: day.id }); }}
                              className={`rounded border px-2 py-1.5 cursor-pointer ${c ? "" : "border-dashed"}`} style={{ borderColor: on ? "#93c5fd" : warnAt.has(k) ? "rgba(234,179,8,0.7)" : "var(--psg-card-border)", backgroundColor: c ? "rgba(59,130,246,0.12)" : "transparent" }}>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-white font-bold">{c ? `×${c.count}` : <span style={muted}>–</span>}</span>
                                {edit && (
                                  <span className="flex gap-1">
                                    {c && <button aria-label="One fewer" onClick={e => { e.stopPropagation(); bump(r.id, day.id, -1); }} className="w-6 h-6 rounded border text-white text-sm leading-none" style={{ borderColor: "var(--psg-card-border)" }}>−</button>}
                                    <button aria-label="One more" onClick={e => { e.stopPropagation(); bump(r.id, day.id, 1); }} className="w-6 h-6 rounded border text-white text-sm leading-none" style={{ borderColor: "var(--psg-card-border)" }}>+</button>
                                  </span>
                                )}
                              </div>
                              {c && <div className="text-[11px] mt-0.5" style={muted}>{c.call && c.end ? `${c.call}–${c.end}` : "No times"}{isNight(c) ? " · night" : ""}{c.split ? ` + ${c.split.call}–${c.split.end}` : ""}</div>}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {(["crew", "freelancer"] as const).map(t => <datalist key={t} id={`plan-positions-${t}`}>{Object.values(initial.rates).filter(x => x.workerType === t && x.position).map(x => <option key={x.position} value={x.position} />)}</datalist>)}
            <datalist id="plan-day-labels">{DAY_LABELS.map(l => <option key={l} value={l} />)}</datalist>
          </div>
          {edit && (
            <div className="flex flex-wrap gap-2">
              <button onClick={addRole} className="px-3 py-1.5 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>+ Add role</button>
              {!hasChief && <button onClick={addChief} className="px-3 py-1.5 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>+ Crew Chief</button>}
              <button onClick={addDay} className="px-3 py-1.5 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>+ Add day</button>
              <button onClick={() => quick("night")} disabled={!sel} title={sel ? "" : "Pick a cell first"} className="px-3 py-1.5 rounded border text-sm text-white disabled:opacity-40" style={{ borderColor: "var(--psg-card-border)" }}>Night shift</button>
              <button onClick={() => quick("split")} disabled={!sel} title={sel ? "" : "Pick a cell first"} className="px-3 py-1.5 rounded border text-sm text-white disabled:opacity-40" style={{ borderColor: "var(--psg-card-border)" }}>Split shift</button>
            </div>
          )}

          {sel && sRole && (
            <div className="rounded border p-3 space-y-2" style={{ borderColor: "#93c5fd" }} aria-label="Shift">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white m-0">{sRole.role || "Role"} · {content.days[sDayI] ? `${dayHead(content.days[sDayI], sDayI)}${content.days[sDayI].label ? ` (${content.days[sDayI].label})` : ""}` : ""}</h3>
                <button onClick={() => setSel(null)} className="text-xs" style={muted}>Close</button>
              </div>
              {!s ? (
                <p className="text-sm m-0" style={muted}>Nobody this day.{edit && <> <button onClick={() => bump(sel.roleId, sel.dayId, 1)} className="text-blue-400 hover:text-blue-300">Add one</button></>}</p>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-3 items-end">
                    <label className="block text-xs" style={muted}>People<input type="number" min={0} max={MAX_HEADCOUNT} value={s.count} disabled={!edit} onChange={e => setCell(sel.roleId, sel.dayId, { ...s, count: Math.max(0, Math.min(MAX_HEADCOUNT, Math.floor(Number(e.target.value) || 0))) })} className={`${inp} w-20`} style={field} /></label>
                    <label className="block text-xs" style={muted}>Call<input type="time" value={s.call ?? ""} disabled={!edit} onChange={e => setCell(sel.roleId, sel.dayId, { ...s, call: e.target.value || null })} className={inp} style={field} /></label>
                    <label className="block text-xs" style={muted}>Finish<input type="time" value={s.end ?? ""} disabled={!edit} onChange={e => setCell(sel.roleId, sel.dayId, { ...s, end: e.target.value || null })} className={inp} style={field} /></label>
                    {s.split ? (
                      <>
                        <label className="block text-xs" style={muted}>Back at<input type="time" value={s.split.call ?? ""} disabled={!edit} onChange={e => setCell(sel.roleId, sel.dayId, { ...s, split: { ...s.split!, call: e.target.value || null } })} className={inp} style={field} /></label>
                        <label className="block text-xs" style={muted}>Finish<input type="time" value={s.split.end ?? ""} disabled={!edit} onChange={e => setCell(sel.roleId, sel.dayId, { ...s, split: { ...s.split!, end: e.target.value || null } })} className={inp} style={field} /></label>
                        {edit && <button onClick={() => setCell(sel.roleId, sel.dayId, { ...s, split: null })} className="text-xs pb-2" style={muted}>No split</button>}
                      </>
                    ) : null}
                  </div>
                  <p className="text-xs m-0" style={muted}>
                    {shiftHours(s) != null ? `${shiftHours(s)} hours${isNight(s) ? ", finishing the next morning" : ""}${s.split ? ", in two parts" : ""}.` : "Add a call and finish to check rest and cost overtime."}
                  </p>
                  <label className="block text-xs" style={muted}>Notes for this shift<input value={s.notes ?? ""} disabled={!edit} maxLength={500} onChange={e => setCell(sel.roleId, sel.dayId, { ...s, notes: e.target.value || null })} className={inp} style={field} /></label>
                  <label className="block text-xs" style={muted}>Kit to bring<input value={s.kit ?? ""} disabled={!edit} maxLength={500} placeholder={sRole.kit ?? "e.g. hand tools, PPE"} onChange={e => setCell(sel.roleId, sel.dayId, { ...s, kit: e.target.value || null })} className={inp} style={field} /></label>
                  {edit && sDayI < content.days.length - 1 && (
                    <button onClick={() => {
                      const cells = { ...content.cells };
                      for (const x of content.days.slice(sDayI + 1)) cells[cellKey(sel.roleId, x.id)] = { ...s };
                      change({ ...content, cells });
                    }} className="text-xs text-blue-400 hover:text-blue-300">Same for the rest of the days</button>
                  )}
                </div>
              )}
              <label className="block text-xs" style={muted}>Kit to bring for every {sRole.role || "role"} shift<input value={sRole.kit ?? ""} disabled={!edit} maxLength={500} onChange={e => change({ ...content, roles: content.roles.map(x => (x.id === sRole.id ? { ...x, kit: e.target.value || null } : x)) })} className={inp} style={field} /></label>
              {sRole.type !== "staff" && <RoleSkillFields role={sRole} edit={edit} inputClass={inp} inputStyle={field} onChange={bits => change({ ...content, roles: content.roles.map(x => (x.id === sRole.id ? { ...x, ...bits } : x)) })} />}
            </div>
          )}
        </section>

        {/* The live summary */}
        <section aria-label="Crew needed" className="rounded-lg border p-4 space-y-2" style={card}>
          <h2 className="text-white font-semibold m-0">Crew needed</h2>
          <dl className="text-sm m-0 divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
            {([
              ["Shifts", String(summary.shifts)],
              ["People at peak", summary.peak ? `${summary.peak}${summary.peakDay ? ` (${summary.peakDay})` : ""}` : "0"],
              ["Freelancers", `${summary.people.freelancer} · invoice us`],
              ["Crew", `${summary.people.crew} · self-billed`],
              ...(summary.people.staff ? [["Staff", `${summary.people.staff} · own arrangements`]] : []),
              ["Hotels", summary.people.freelancer ? `Freelancers only: ${summary.rooms} ${summary.rooms === 1 ? "room" : "rooms"}, ${summary.roomNights} room-nights` : "None (no freelancers)"],
              ["Crew cost", `${gbp(summary.cost)} at rate card`],
              ...(summary.charge ? [["Client charge", `${gbp(summary.charge)} at rate card${cardMargin != null ? ` · margin ${cardMargin}%` : ""}`]] : []),
              ...(summary.quoted != null ? [["Quoted", `${gbp(summary.quoted)}${margin != null ? ` · margin ${margin}%` : ""}`]] : []),
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 py-1.5" style={{ borderColor: "var(--psg-card-border)" }}><dt style={muted}>{k}</dt><dd className="m-0 text-white font-semibold text-right">{v}</dd></div>
            ))}
          </dl>
          {summary.charge > 0 && summary.uncharged.length > 0 && <p className="text-xs m-0" style={muted}>No client charge on the <Link href={h("/crew/rates")} className="underline">rate card</Link> (or no times for an hourly charge), so not in the client charge: {summary.uncharged.filter(Boolean).join(", ")}</p>}
          {summary.unpriced.length > 0 && <p className="text-xs m-0 text-yellow-300">Not on the <Link href={h("/crew/rates")} className="underline">rate card</Link>, so not costed: {summary.unpriced.filter(Boolean).join(", ")}</p>}
          {checks.length > 0 && (
            <div className="rounded border p-2 text-xs space-y-1" style={{ borderColor: "rgba(234,179,8,0.6)", backgroundColor: "rgba(234,179,8,0.08)" }} role="status">
              <p className="m-0 font-semibold text-yellow-300">Check</p>
              {checks.map((c, i) => <p key={i} className="m-0 text-yellow-100">{c.text}</p>)}
              <p className="m-0" style={muted}>A warning only: you can still save and book.</p>
            </div>
          )}
          <p className="text-xs m-0" style={muted}>Costs use the rate card; someone&apos;s own rate applies once they&apos;re picked. Shifts of {HALF_DAY_HOURS} hours or less cost a half day.</p>
        </section>
      </div>
      {!tpl && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
          <PickPeople key={plan.updatedAt} planId={plan.id} content={plan.content} dirty={dirty} cancelled={plan.status === "cancelled"} />
        </div>
      )}
      {!tpl && <Accommodation key={`a${plan.updatedAt}`} planId={plan.id} />}
      {!tpl && <RateCrew key={`r${plan.updatedAt}`} planId={plan.id} />}
      {!tpl && plan.status !== "cancelled" && (
        <WorkedTimes key={`t${plan.updatedAt}`} planId={plan.id} />
      )}
    </div>
  );
}
