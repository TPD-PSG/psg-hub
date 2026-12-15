"use client";
// Finance › Projections stage 4 (13 Dec 2026): a version's staff plan. People (role, employer, months paid,
// salary) with employer NI and pension worked out (15% over £5,000; 3.5% of the whole salary; a yearly
// figure of their own replaces either), Employment Allowance off the company's NI from April, and the
// year's rates in one box. Lines "from the staff plan" carry it into the weekly cash; "Link lines" sets
// the wages, NI and pension lines up in one go. Pay shows only with the See salaries tick; everyone with
// Projections sees the company's monthly totals.
// Sections (15 Dec 2026, Toby): people go into teams he names (Management, Workshop…), stored as the row's
// office (the workbook's Office column fills it). Each section has a heading with its people's pay added up;
// they're headings only, the cash lines still cover the whole plan or one part. Drag a person by the ⋮⋮ handle
// to move them up or down, or onto another section's heading or people to put them in that section; drag a
// section's heading by its handle to move the whole section (No section stays last).
import { useEffect, useState } from "react";
import { confirmDialog, promptDialog } from "@/components/Dialogs";
import { fmtMoney } from "@/lib/format";

type Kind = "wages" | "ni" | "pension";
type Months = number[];
export type StaffPerson = {
  id: number; role: string; name: string | null; company: string | null; entityId: number | null; office: string | null; director: boolean; months: boolean[]; counted: boolean;
  salary: number | null; niOverride: number | null; pensionOverride: number | null; worked: { wages: number; ni: number; pension: number } | null;
  /** pay review: their own salary from 1 April (null = salary + the review %), and what's paid this year */
  reviewedSalary?: number | null; paid?: number | null;
};
export type StaffPlanData = {
  rates: { niRate: number; niThreshold: number; pensionRate: number; ea: number; reviewPct?: number }; eaClaim: boolean;
  months: { wages: Months; niBefore: Months; ea: Months; ni: Months; pension: Months };
  totals: { wages: number; niBefore: number; ea: number; ni: number; pension: number };
  employers: { id: number; name: string; company: number }[]; linked: number[]; guess: Partial<Record<Kind, number>>;
};
type V = {
  id: number; entityId: number; company: string; canEdit: boolean; seeSalaries: boolean;
  lines: { id: number; name: string; section: string; rule: string }[];
  staff: StaffPerson[]; staffPlan: StaffPlanData;
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium";
const blue = { backgroundColor: "var(--psg-blue)" };
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const whole = (n: number) => (Math.round(n) ? fmtMoney(n, { whole: true }) : "–");
const cell = (n: number) => (Math.round(n) ? Math.round(n).toLocaleString("en-GB") : "");
const KIND_LABEL: Record<Kind, string> = { wages: "Wages", ni: "Employer NI", pension: "Pension" };

async function send(url: string, method: string, body?: unknown): Promise<string | null> {
  const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  if (r?.ok) return null;
  return (await r?.json().catch(() => null))?.error ?? "That didn't save. Try again.";
}

function Field({ value, onSave, disabled, label, width = "w-28", placeholder, suffix }: { value: number | null; onSave: (n: number | null) => void; disabled: boolean; label: string; width?: string; placeholder?: string; suffix?: string }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the saved figure after a reload
  useEffect(() => { setText(value == null ? "" : String(value)); }, [value]);
  const commit = () => {
    const t = text.replace(/[£,%\s]/g, "");
    const n = t === "" ? null : Number(t);
    if (n !== null && !Number.isFinite(n)) { setText(value == null ? "" : String(value)); return; }
    if (n !== value) onSave(n);
  };
  return (
    <span className="inline-flex items-center gap-1">
      <input aria-label={label} className={`${inp} ${width} text-right`} style={inpStyle} inputMode="decimal" disabled={disabled} value={text} placeholder={placeholder}
        onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      {suffix && <span className="text-xs" style={muted}>{suffix}</span>}
    </span>
  );
}

function LinkLines({ v, onChanged }: { v: V; onChanged: () => Promise<void> }) {
  const costs = v.lines.filter(l => l.section === "overhead" || l.section === "cost_of_sales");
  const [pick, setPick] = useState<Record<Kind, number | "">>({ wages: v.staffPlan.guess.wages ?? "", ni: v.staffPlan.guess.ni ?? "", pension: v.staffPlan.guess.pension ?? "" });
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const chosen = (Object.entries(pick) as [Kind, number | ""][]).filter(([, id]) => id !== "");
  const dup = new Set(chosen.map(([, id]) => id)).size !== chosen.length;
  const apply = async () => {
    setBusy(true); setErr("");
    for (const [kind, id] of chosen) {
      const e = await send(`/api/finance/projections/versions/${v.id}/lines/${id}`, "PATCH", { rule: "staff", data: { kind, who: "all", later: kind !== "wages" && later } });
      if (e) { setErr(e); break; }
    }
    setBusy(false);
    await onChanged();
  };
  return (
    <div className="rounded border p-3 space-y-2" style={{ ...border, backgroundColor: "rgba(91,141,239,0.08)" }}>
      <div className="text-sm text-white font-medium">Put the staff plan into the cash</div>
      <p className="text-xs" style={muted}>Choose the lines that should be worked out from the staff plan. Their typed figures (the workbook&apos;s) are replaced; Save as new version first to keep them.</p>
      <div className="grid sm:grid-cols-3 gap-2">
        {(["wages", "ni", "pension"] as Kind[]).map(k => (
          <label key={k} className="flex flex-col gap-1 text-xs" style={muted}>{KIND_LABEL[k]} line
            <select className={inp} style={inpStyle} value={pick[k]} onChange={e => setPick(p => ({ ...p, [k]: e.target.value === "" ? "" : Number(e.target.value) }))}>
              <option value="">None</option>
              {costs.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={later} onChange={e => setLater(e.target.checked)} /> Pay NI and pension the month after (by the 22nd), not with the wages</label>
      {dup && <p className="text-xs text-red-400">Choose a different line for each.</p>}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
      <button type="button" disabled={busy || !chosen.length || dup} onClick={() => void apply()} className={`${btn} text-white disabled:opacity-50`} style={blue}>{busy ? "Linking…" : "Work these out from the staff plan"}</button>
    </div>
  );
}

/** A text box saved when you leave it: a person's job title, name or section (a section can be typed new or
 *  picked from those already used). `required` boxes go back to what was saved if emptied. */
function TextBox({ value, label, onSave, list, placeholder, width = "w-32", max = 200, required = false }: { value: string | null; label: string; onSave: (s: string) => void; list?: string; placeholder?: string; width?: string; max?: number; required?: boolean }) {
  const [text, setText] = useState(value ?? "");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the saved text after a reload
  useEffect(() => { setText(value ?? ""); }, [value]);
  return <input aria-label={label} list={list} className={`${inp} ${width}`} style={inpStyle} value={text} maxLength={max} placeholder={placeholder}
    onChange={e => setText(e.target.value)}
    onBlur={() => { const t = text.trim(); if (required && !t) { setText(value ?? ""); return; } if (t !== (value ?? "")) onSave(t); }}
    onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setText(value ?? ""); } }} />;
}

function AddPerson({ v, onDone }: { v: V; onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState("");
  const [name, setName] = useState("");
  const [emp, setEmp] = useState<number>(v.entityId);
  const [section, setSection] = useState("");
  const [salary, setSalary] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={`${btn} border`} style={{ ...border, ...muted }}>+ Add a person</button>;
  const add = async () => {
    setBusy(true); setErr("");
    const e = await send(`/api/finance/projections/versions/${v.id}/staff`, "POST", { role, name, office: section, entityId: emp, salary: salary.replace(/[£,\s]/g, "") });
    setBusy(false);
    if (e) { setErr(e); return; }
    setRole(""); setName(""); setSalary(""); setOpen(false);
    await onDone();
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs" style={muted}>Role<input autoFocus className={inp} style={inpStyle} value={role} onChange={e => setRole(e.target.value)} maxLength={200} /></label>
      <label className="flex flex-col gap-1 text-xs" style={muted}>Name (or leave blank for a new post)<input className={inp} style={inpStyle} value={name} onChange={e => setName(e.target.value)} maxLength={200} /></label>
      <label className="flex flex-col gap-1 text-xs" style={muted}>Section<input list="staff-sections" className={`${inp} w-32`} style={inpStyle} value={section} onChange={e => setSection(e.target.value)} maxLength={60} placeholder="No section" /></label>
      <label className="flex flex-col gap-1 text-xs" style={muted}>Employed by
        <select className={inp} style={inpStyle} value={emp} onChange={e => setEmp(Number(e.target.value))}>
          {v.staffPlan.employers.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs" style={muted}>Salary a year (£)<input className={`${inp} w-28 text-right`} style={inpStyle} inputMode="decimal" value={salary} onChange={e => setSalary(e.target.value)} /></label>
      <button type="button" disabled={busy || !role.trim() || salary.trim() === ""} onClick={() => void add()} className={`${btn} text-white disabled:opacity-50`} style={blue}>{busy ? "Adding…" : "Add"}</button>
      <button type="button" onClick={() => setOpen(false)} className={`${btn}`} style={muted}>Cancel</button>
      {err && <p className="w-full text-sm text-red-400" role="alert">{err}</p>}
    </div>
  );
}

export function StaffPlan({ v, onChanged }: { v: V; onChanged: () => Promise<void> }) {
  const [err, setErr] = useState("");
  const sp = v.staffPlan;
  const canRates = v.canEdit;
  const canPeople = v.canEdit && v.seeSalaries;
  const patchVersion = async (body: unknown) => { const e = await send(`/api/finance/projections/versions/${v.id}`, "PATCH", body); setErr(e ?? ""); if (!e) await onChanged(); };
  const patchPerson = async (id: number, body: unknown) => { const e = await send(`/api/finance/projections/versions/${v.id}/staff/${id}`, "PATCH", body); setErr(e ?? ""); if (!e) await onChanged(); };
  const remove = async (p: StaffPerson) => {
    if (!(await confirmDialog(`Take ${p.name ? `${p.name} (${p.role})` : p.role} out of this version's staff plan?`, { danger: true, confirmLabel: "Take out" }))) return;
    const e = await send(`/api/finance/projections/versions/${v.id}/staff/${p.id}`, "DELETE");
    setErr(e ?? ""); if (!e) await onChanged();
  };
  const linked = v.lines.filter(l => sp.linked.includes(l.id));
  // sections in the order they first come in the plan, people with none at the end
  const names = [...new Set(v.staff.map(p => p.office?.trim() || "").filter(Boolean))];
  const groups = names.length ? [...names.map(n => ({ name: n, people: v.staff.filter(p => (p.office?.trim() || "") === n) })), { name: "", people: v.staff.filter(p => !p.office?.trim()) }].filter(g => g.people.length) : [{ name: "", people: v.staff }];
  const cols = canPeople ? 12 : 10;
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<{ id: number | null; section: string } | null>(null);
  // drop the dragged person before person `beforeId` (or at the end of `section` when null)
  const drop = async (beforeId: number | null, section: string) => {
    const who = v.staff.find(p => p.id === drag);
    setDrag(null); setOver(null);
    if (!who) return;
    const flat = groups.flatMap(g => g.people.map(p => ({ id: p.id, section: g.name }))).filter(x => x.id !== who.id);
    let at = beforeId != null ? flat.findIndex(x => x.id === beforeId) : -1;
    if (at < 0) { const last = flat.map(x => x.section).lastIndexOf(section); at = last < 0 ? (section ? 0 : flat.length) : last + 1; }
    flat.splice(at, 0, { id: who.id, section });
    if (flat.every((x, i) => x.id === v.staff[i]?.id && x.section === (v.staff[i]?.office?.trim() || ""))) return;
    const e = await send(`/api/finance/projections/versions/${v.id}/staff`, "PATCH", { order: flat });
    setErr(e ?? ""); await onChanged();
  };
  // whole sections move too: drag a section's heading onto another to put it before that one
  const [dragSec, setDragSec] = useState<string | null>(null);
  const [overSec, setOverSec] = useState<string | null>(null);
  const dropSection = async (before: string) => {
    const from = dragSec;
    setDragSec(null); setOverSec(null);
    const moving = groups.find(g => g.name === from);
    if (!moving || from === before) return;
    const rest = groups.filter(g => g.name !== from);
    const at = rest.findIndex(g => g.name === before);
    rest.splice(at < 0 ? rest.length : at, 0, moving);
    const flat = rest.flatMap(g => g.people.map(p => ({ id: p.id, section: g.name })));
    if (flat.every((x, i) => x.id === v.staff[i]?.id)) return;
    const e = await send(`/api/finance/projections/versions/${v.id}/staff`, "PATCH", { order: flat });
    setErr(e ?? ""); await onChanged();
  };
  const sectionZone = (name: string) => canPeople && dragSec != null ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); if (overSec !== name) setOverSec(name); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); void dropSection(name); },
  } : {};
  const dropZone = (id: number | null, section: string) => canPeople && drag != null ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); if (over?.id !== id || over?.section !== section) setOver({ id, section }); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); void drop(id, section); },
  } : {};
  const rename = async (from: string) => {
    const to = await promptDialog(`Rename the section "${from}" to:`, { confirmLabel: "Rename", placeholder: from });
    if (!to || to === from) return;
    for (const p of v.staff.filter(x => (x.office?.trim() || "") === from)) {
      const e = await send(`/api/finance/projections/versions/${v.id}/staff/${p.id}`, "PATCH", { office: to });
      if (e) { setErr(e); return; }
    }
    setErr(""); await onChanged();
  };
  const employerName = (p: StaffPerson) => sp.employers.find(e => e.id === p.entityId)?.name ?? p.company ?? v.company;
  const row = (label: string, a: Months, total: number, strong = false) => (
    <tr className="border-t" style={border}>
      <th scope="row" className={`px-3 py-1 text-left whitespace-nowrap ${strong ? "font-semibold text-white" : "font-normal"}`}>{label}</th>
      {a.map((n, i) => <td key={i} className={`px-2 py-1 text-right tabular-nums ${strong ? "font-semibold text-white" : ""}`}>{cell(n)}</td>)}
      <td className={`px-3 py-1 text-right tabular-nums ${strong ? "font-semibold" : ""} text-white`}>{cell(total) || "–"}</td>
    </tr>
  );

  return (
    <div className="rounded-lg border p-4 space-y-4" style={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="text-white font-semibold">Staff plan</h3>
        <div className="flex flex-wrap gap-4 text-sm">
          <span><span style={muted}>Wages </span><span className="text-white">{whole(sp.totals.wages)}</span></span>
          <span><span style={muted}>Employer NI </span><span className="text-white">{whole(sp.totals.ni)}</span>{sp.totals.ea > 0 && <span className="text-xs" style={muted}> after {whole(sp.totals.ea)} allowance</span>}</span>
          <span><span style={muted}>Pension </span><span className="text-white">{whole(sp.totals.pension)}</span></span>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4 text-sm">
        <label className="flex flex-col gap-1 text-xs" style={muted}>Pay review from 1 April
          <Field label="Pay review from 1 April, percent" value={sp.rates.reviewPct ?? 0} disabled={!canRates} width="w-16" suffix="%" onSave={n => void patchVersion({ staffRates: { reviewPct: n ?? 0 } })} />
        </label>
        <label className="flex flex-col gap-1 text-xs" style={muted}>Employer NI
          <span className="inline-flex items-center gap-1"><Field label="Employer NI rate" value={sp.rates.niRate} disabled={!canRates} width="w-16" suffix="% over" onSave={n => void patchVersion({ staffRates: { niRate: n } })} />
            <Field label="NI threshold a year" value={sp.rates.niThreshold} disabled={!canRates} width="w-24" suffix="a year" onSave={n => void patchVersion({ staffRates: { niThreshold: n } })} /></span>
        </label>
        <label className="flex flex-col gap-1 text-xs" style={muted}>Pension (of the whole salary)
          <Field label="Pension rate" value={sp.rates.pensionRate} disabled={!canRates} width="w-16" suffix="%" onSave={n => void patchVersion({ staffRates: { pensionRate: n } })} />
        </label>
        <label className="flex flex-col gap-1 text-xs" style={muted}>Employment Allowance
          <span className="inline-flex items-center gap-2">
            <input type="checkbox" aria-label="This company claims the Employment Allowance" disabled={!canRates} checked={sp.eaClaim} onChange={e => void patchVersion({ eaClaim: e.target.checked })} />
            <span className="text-xs">claimed, up to</span>
            <Field label="Employment Allowance amount" value={sp.rates.ea} disabled={!canRates || !sp.eaClaim} width="w-24" onSave={n => void patchVersion({ staffRates: { ea: n } })} />
          </span>
        </label>
      </div>
      <p className="text-xs" style={muted}>
        These are for {v.company}&apos;s year (every version shares them): check them each April. Salaries in the plan are last year&apos;s: the pay review
        from 1 April lifts them all for the whole year (type someone&apos;s own salary from 1 April where theirs differs). NI is worked out a month at a time on pay above the threshold ÷ 12
        (directors on the year&apos;s running total). The allowance comes off this company&apos;s NI from April until it&apos;s used; HMRC usually allows only one claim across connected companies, so check with the accountant.
      </p>

      {linked.length
        ? <p className="text-sm"><span style={muted}>In the cash through: </span><span className="text-white">{linked.map(l => l.name).join(", ")}</span><span className="text-xs" style={muted}> (change a line to stop it)</span></p>
        : v.canEdit && v.staff.length ? <LinkLines v={v} onChanged={onChanged} /> : v.staff.length ? <p className="text-sm" style={muted}>The staff plan isn&apos;t in the cash yet: no line is worked out from it.</p> : null}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-left" style={muted}>
            {canPeople && <th scope="col" className="w-6"><span className="sr-only">Move</span></th>}<th scope="col" className="px-2 py-1.5 font-medium">Job title</th><th scope="col" className="px-2 py-1.5 font-medium">Name</th><th scope="col" className="px-2 py-1.5 font-medium">Section</th>
            <th scope="col" className="px-2 py-1.5 font-medium">Employed by</th><th scope="col" className="px-2 py-1.5 font-medium">Paid (Apr–Mar)</th>
            <th scope="col" className="px-2 py-1.5 font-medium text-right">Salary (last year)</th>
            <th scope="col" className="px-2 py-1.5 font-medium text-right">From 1 April</th>
            <th scope="col" className="px-2 py-1.5 font-medium text-right">NI a year</th><th scope="col" className="px-2 py-1.5 font-medium text-right">Pension a year</th>
            <th scope="col" className="px-2 py-1.5 font-medium">Director</th>{canPeople && <th scope="col"><span className="sr-only">Take out</span></th>}
          </tr></thead>
          <tbody>
            {groups.map(g => {
              const counted = g.people.filter(p => p.counted);
              const add = (f: (p: StaffPerson) => number | null | undefined) => counted.reduce((t, p) => t + (f(p) ?? 0), 0);
              const pay = counted.every(p => p.paid != null);
              return [
              names.length ? (
                <tr key={`s-${g.name}`} className="border-t" {...(dragSec != null ? sectionZone(g.name) : dropZone(null, g.name))}
                  style={{ ...border, opacity: dragSec === g.name ? 0.4 : 1, ...(over && over.id === null && over.section === g.name ? { boxShadow: "inset 0 -2px 0 #60a5fa" } : overSec === g.name ? { boxShadow: "inset 0 2px 0 #60a5fa" } : {}) }}>
                  <th scope="rowgroup" colSpan={cols} className="px-2 pt-3 pb-1 text-left">
                    {canPeople && g.name && (
                      <span draggable role="button" tabIndex={-1} aria-label={`Drag the ${g.name} section to move it`} title="Drag to move the whole section"
                        onDragStart={e => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", g.name); setDragSec(g.name); }}
                        onDragEnd={() => { setDragSec(null); setOverSec(null); }}
                        className="cursor-grab select-none mr-1.5 text-base leading-none font-normal" style={muted}>⋮⋮</span>
                    )}
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-white">{g.name || "No section"}</span>
                    <span className="ml-2 text-xs font-normal" style={muted}>{g.people.length} {g.people.length === 1 ? "person" : "people"}
                      {pay && counted.length > 0 && <> · pay {whole(add(p => p.paid))} · NI {whole(add(p => p.worked?.ni))} · pension {whole(add(p => p.worked?.pension))}</>}</span>
                    {canPeople && g.name && <button type="button" onClick={() => void rename(g.name)} className="ml-2 text-xs font-normal underline" style={{ color: "#93c5fd" }}>Rename</button>}
                  </th>
                </tr>
              ) : null,
              ...g.people.map(p => (
              <tr key={p.id} className="border-t align-top" {...dropZone(p.id, g.name)}
                style={{ ...border, opacity: drag === p.id ? 0.4 : p.counted ? 1 : 0.6, ...(over?.id === p.id ? { boxShadow: "inset 0 2px 0 #60a5fa" } : {}) }}>
                {canPeople && (
                  <td className="pl-1 py-1.5">
                    <span draggable role="button" tabIndex={-1} aria-label={`Drag ${p.role} to move them`} title="Drag to move up, down or into another section"
                      onDragStart={e => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(p.id)); setDrag(p.id); }}
                      onDragEnd={() => { setDrag(null); setOver(null); }}
                      className="cursor-grab select-none px-1 text-base leading-none" style={muted}>⋮⋮</span>
                  </td>
                )}
                <td className="px-2 py-1.5 text-white whitespace-nowrap">{canPeople ? <TextBox value={p.role} label={`Job title of ${p.role}`} width="w-44" required onSave={r => void patchPerson(p.id, { role: r })} /> : p.role}{!p.counted && <div className="text-xs whitespace-normal" style={muted}>Not counted here: another company employs them</div>}</td>
                <td className="px-2 py-1.5 whitespace-nowrap" style={muted}>{canPeople ? <TextBox value={p.name} label={`Name of ${p.role}`} placeholder="New post" onSave={n => void patchPerson(p.id, { name: n })} /> : p.name ?? "New post"}</td>
                <td className="px-2 py-1.5">{canPeople ? <TextBox value={p.office} label={`Section of ${p.role}`} list="staff-sections" placeholder="No section" max={60} onSave={o => void patchPerson(p.id, { office: o })} /> : <span style={muted}>{p.office ?? ""}</span>}</td>
                <td className="px-2 py-1.5">
                  {canPeople
                    ? <select aria-label={`Employer of ${p.role}`} className={`${inp} max-w-[11rem]`} style={inpStyle} value={p.entityId ?? v.entityId} onChange={e => void patchPerson(p.id, { entityId: Number(e.target.value) })}>
                        {sp.employers.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                      </select>
                    : <span style={muted}>{employerName(p)}</span>}
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex gap-0.5" role="group" aria-label={`Months ${p.role} is paid`}>
                    {MONTHS.map((m, i) => (
                      <button key={m} type="button" disabled={!canPeople} aria-pressed={p.months[i] === true} title={m}
                        onClick={() => void patchPerson(p.id, { months: MONTHS.map((_, j) => (j === i ? !p.months[j] : p.months[j] === true)) })}
                        className="w-5 h-6 text-[10px] rounded disabled:cursor-default"
                        style={{ backgroundColor: p.months[i] ? "rgba(91,141,239,0.45)" : "transparent", color: p.months[i] ? "#fff" : "var(--psg-muted)", border: "1px solid var(--psg-card-border)" }}>{m[0]}</button>
                    ))}
                  </div>
                </td>
                <td className="px-2 py-1.5 text-right">
                  {p.salary == null ? <span style={muted} aria-label="Hidden">•••••</span>
                    : canPeople ? <Field label={`Salary of ${p.role}`} value={p.salary} disabled={false} onSave={n => void patchPerson(p.id, { salary: n ?? 0 })} />
                    : whole(p.salary)}
                </td>
                <td className="px-2 py-1.5 text-right">
                  {p.paid == null ? <span style={muted} aria-label="Hidden">•••••</span>
                    : canPeople ? <Field label={`Salary from 1 April for ${p.role}`} value={p.reviewedSalary ?? null} placeholder={cell(p.paid) || "0"} disabled={false} onSave={n => void patchPerson(p.id, { reviewedSalary: n })} />
                    : whole(p.paid)}
                  {p.paid != null && p.reviewedSalary != null && <div className="text-[11px]" style={muted}>their own figure</div>}
                </td>
                {(["ni", "pension"] as const).map(k => {
                  const over = k === "ni" ? p.niOverride : p.pensionOverride;
                  return (
                    <td key={k} className="px-2 py-1.5 text-right">
                      {!p.worked ? <span style={muted} aria-label="Hidden">•••••</span>
                        : canPeople ? <Field label={`${k === "ni" ? "NI" : "Pension"} a year for ${p.role}`} value={over} placeholder={cell(p.worked[k]) || "0"} disabled={false} width="w-24"
                            onSave={n => void patchPerson(p.id, { [k === "ni" ? "niOverride" : "pensionOverride"]: n })} />
                        : <span>{whole(p.worked[k])}</span>}
                      {p.worked && over != null && <div className="text-[11px]" style={muted}>their own figure</div>}
                    </td>
                  );
                })}
                <td className="px-2 py-1.5"><input type="checkbox" aria-label={`${p.role} is a director`} disabled={!canPeople} checked={p.director} onChange={e => void patchPerson(p.id, { director: e.target.checked })} /></td>
                {canPeople && <td className="px-2 py-1.5"><button type="button" onClick={() => void remove(p)} className="text-xs underline" style={{ color: "#f87171" }}>Take out</button></td>}
              </tr>
              )),
              ];
            })}
            {!v.staff.length && <tr><td colSpan={cols} className="px-2 py-2" style={muted}>No one in the staff plan yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <datalist id="staff-sections">{names.map(n => <option key={n} value={n} />)}</datalist>
      {canPeople && <AddPerson v={v} onDone={onChanged} />}
      {!v.seeSalaries && <p className="text-xs" style={muted}>Each person&apos;s pay is hidden: it needs the See salaries tick (Admin › Users). The totals below are the whole company&apos;s.</p>}
      {canPeople && <p className="text-xs" style={muted}>From 1 April, NI and pension show the worked-out figure in grey: type a figure to use their own instead (clear it to go back).</p>}

      <div className="overflow-x-auto rounded border" style={border}>
        <table className="w-full text-xs">
          <thead><tr style={muted}>
            <th scope="col" className="px-3 py-1.5 text-left font-medium">By month (counted staff)</th>
            {MONTHS.map(m => <th key={m} scope="col" className="px-2 py-1.5 text-right font-medium">{m}</th>)}
            <th scope="col" className="px-3 py-1.5 text-right font-medium">Year</th>
          </tr></thead>
          <tbody>
            {row("Wages", sp.months.wages, sp.totals.wages)}
            {sp.totals.ea > 0 && row("Employer NI before the allowance", sp.months.niBefore, sp.totals.niBefore)}
            {sp.totals.ea > 0 && row("Employment Allowance", sp.months.ea.map(x => -x), -sp.totals.ea)}
            {row("Employer NI", sp.months.ni, sp.totals.ni)}
            {row("Pension", sp.months.pension, sp.totals.pension)}
            {row("Total staff cost", sp.months.wages.map((w, i) => w + sp.months.ni[i] + sp.months.pension[i]), sp.totals.wages + sp.totals.ni + sp.totals.pension, true)}
          </tbody>
        </table>
      </div>
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
    </div>
  );
}
