"use client";
// Finance › Projections stage 2 (13 Dec 2026): a version's weekly cash grid, grouped like the workbook.
// Typed lines are changed week by week (click a week); a line can instead repeat ("£X every month from …")
// or be a percentage of other lines. Settings: cash at the start, VAT owed at the start, whether the Hub
// works out each quarter's VAT (paid a month and 7 days after the quarter) and when the quarters end.
// "Save as new version" keeps the old one as it was. GroupView adds the companies' newest versions up.
// Stage 3 (13 Dec 2026): tabs for the monthly P&L and the balance sheet (ProjectionsAccounts.tsx), and Download Excel.
// Stage 4 (13 Dec 2026): the staff plan (ProjectionsStaff.tsx) and lines "from the staff plan".
// Stage 5 (13 Dec 2026): "What the Hub knows" (ProjectionsHub.tsx) under the grid, and which line took Hub figures.
// Stage 6 (13 Dec 2026): the Purchase tests tab (ProjectionsIdeas.tsx).
// Extras (13 Dec 2026): Download PDF (cash by month, P&L, balance sheet, weekly cash; no pay); the Actual so far
// tab (ProjectionsActuals.tsx); "+ New Sage code" under the line's Sage code (ProjectionsSageCode.tsx);
// a year following on from the year before (ProjectionsFollow.tsx).
import { quartersOf } from "@/lib/projectionsReviewCore";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useGridHover } from "./useGridHover";
import { confirmDialog, promptDialog } from "@/components/Dialogs";
import { WhatIf } from "./ProjectionsWhatIf";
import { fmtDate, fmtMoney } from "@/lib/format";
import { SECTIONS, SECTION_LABELS, codeFits, type Section } from "@/lib/projectionsCore";
import { BSView, PLView, type BS, type PL, type PLSettings } from "./ProjectionsAccounts";
import { StaffPlan, type StaffPerson, type StaffPlanData } from "./ProjectionsStaff";
import { HubFigures } from "./ProjectionsHub";
import { PurchaseTests } from "./ProjectionsIdeas";
import { ActualsView } from "./ProjectionsActuals";
import { NewSageCode, SECTION_RANGE } from "./ProjectionsSageCode";
import { FollowOn, type Follow } from "./ProjectionsFollow";
import { GroupBSView, GroupPL, type InterPair, type Relief } from "./ProjectionsGroupAccounts";
import type { GroupBS, GroupSummary } from "@/lib/projectionsGroupAccounts";

type Every = "week" | "month" | "quarter" | "year";
type StaffKind = "wages" | "ni" | "pension";
type RuleData = { amount: number; every: Every; from: number; to: number | null } | { of: number[]; pct: number; exVat: boolean } | { kind: StaffKind; who: "all" | "part"; later: boolean } | null;
type Line = {
  id: number; section: Section; dir: string; nominalCode: string; nominalName: string | null; name: string; part: { id: number; name: string } | null; otherEntityId?: number | null; loanRate?: number | null; loanOwed?: number | null; loanCarry?: { rate: number; owed: number; from: string } | null;
  note?: string | null; cellNotes?: Record<string, string>; vat: boolean; rule: "typed" | "repeat" | "percent" | "staff"; ruleData: RuleData; amounts: number[]; total: number; replaced: boolean;
};
type Quarter = { end: string; due: string; owed: number; week: number | null };
type Version = {
  id: number; label: string; source: string | null; createdAt: string; by: string | null; latest: boolean; main?: boolean; company: string; entityId: number; yearEnd: string;
  settings: { openingBalance: number; openingVat: number; vatWorked: boolean; vatStagger: number; startsFrom: string | null; startWeek: number };
  follow?: Follow;
  groupCompanies?: { id: number; name: string }[];
  ct?: { switchOn: boolean; owed: number; due: string; typed: boolean; week: number | null };
  parts: { id: number; name: string }[]; weeks: string[]; notes: { label: string; week: number; text: string }[]; lines: Line[];
  grid: {
    sections: { section: Section; amounts: number[]; total: number }[]; auto?: { id: number; amounts: number[]; total: number }[]; vat: { amounts: number[]; total: number; quarters: Quarter[]; later: number } | null;
    moneyIn: number[]; moneyOut: number[]; net: number[]; opening: number[]; closing: number[]; lowest: { week: number; amount: number }; yearEnd: number;
  };
  staff: StaffPerson[]; staffPlan: StaffPlanData;
  seeSalaries: boolean; canEdit: boolean; mayEdit?: boolean; admin?: boolean;
  signed?: { at: string; by: string | null; note: string | null } | null; yearSigned?: string | null;
  actual?: { weeks: number; through: string | null; from: string | null } | null;
  pl: { all: PL; parts: Record<string, PL> }; bs: BS; plSettings: PLSettings; nominalNames: Record<string, string>;
  yearWeeks: { count: number; left: number; lastWeek: string | null };
};
type Nominal = { code: string; name: string };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium";
const blue = { backgroundColor: "var(--psg-blue)" };
const red = "#f87171";
const whole = (n: number) => (Math.round(n) ? fmtMoney(n, { whole: true }) : "–");
const cell = (n: number) => (Math.round(n) ? Math.round(n).toLocaleString("en-GB") : "");
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const monthOf = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
/** A firmer line down the grid where a new month starts (15 Dec 2026) */
// weeks before the projection's start day (from) aren't shown at all (16 Dec 2026)
const ms = (weeks: string[], i: number, from = 0) => (i < from ? " hidden" : i > from && monthOf(weeks[i]) !== monthOf(weeks[i - 1]) ? " proj-ms" : "");
const STAGGERS = [{ v: 3, t: "Mar, Jun, Sep, Dec" }, { v: 1, t: "Jan, Apr, Jul, Oct" }, { v: 2, t: "Feb, May, Aug, Nov" }];
const EVERY_TEXT: Record<Every, string> = { week: "every week", month: "every month", quarter: "every quarter", year: "once" };
const STAFF_TEXT: Record<StaffKind, string> = { wages: "Wages", ni: "Employer NI", pension: "Pension" };

async function send(url: string, method: string, body?: unknown): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  const d = await r?.json().catch(() => ({})) ?? {};
  return r?.ok ? { ok: true, data: d } : { ok: false, error: d.error ?? "That didn't save. Try again." };
}

function ruleText(l: Line, lines: Line[]) {
  if (l.rule === "repeat" && l.ruleData && "every" in l.ruleData) return `${fmtMoney(l.ruleData.amount, { whole: true })} ${EVERY_TEXT[l.ruleData.every]}`;
  if (l.rule === "percent" && l.ruleData && "of" in l.ruleData) {
    const d = l.ruleData;
    const names = d.of.map(id => lines.find(x => x.id === id)?.name).filter(Boolean);
    return `${d.pct}% of ${names.length > 1 ? `${names.length} lines` : names[0] ?? "a line"}${d.exVat ? " (ex VAT)" : ""}`;
  }
  if (l.rule === "staff" && l.ruleData && "kind" in l.ruleData) {
    const d = l.ruleData;
    return `${STAFF_TEXT[d.kind]} from the staff plan${d.who === "part" ? ` (${l.part?.name ?? "this part"} only)` : ""}${d.later ? ", the month after" : ""}`;
  }
  return null;
}

export function VersionView({ id, onSaved }: { id: number; onSaved: (newId: number) => void }) {
  const [v, setV] = useState<Version | null>(null);
  const [err, setErr] = useState("");
  const [nominals, setNominals] = useState<Nominal[]>([]);
  // a Sage code added from a picker joins the list straight away (and replaces one that was hidden)
  const addNominal = useCallback((n: Nominal) => setNominals(list => [...list.filter(x => x.code !== n.code), n].sort((x, y) => x.code.localeCompare(y.code))), []);
  const [editing, setEditing] = useState<{ line: Line | null; section: Section } | null>(null);
  const [cellEdit, setCellEdit] = useState<{ line: number; week: number; value: string } | null>(null);
  // the little pop-up for a note on one cell (16 Dec 2026)
  const [cellNote, setCellNote] = useState<{ line: number; name: string; week: number; text: string; had: boolean; x: number; y: number } | null>(null);
  const [tab, setTab] = useState<"cash" | "pl" | "bs" | "actual" | "tests" | "whatif">("cash");

  const load = useCallback(async () => {
    const r = await fetch(`/api/finance/projections/versions/${id}`).catch(() => null);
    if (!r?.ok) { setErr("Couldn't open that version."); return; }
    setErr(""); setV(await r.json());
  }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the version when it changes
  useEffect(() => { setV(null); void load(); }, [load]);
  useEffect(() => {
    if (!v?.entityId) return;
    void fetch(`/api/finance/nominal-codes?all=1&entityId=${v.entityId}`).then(r => (r.ok ? r.json() : null)).then(d => d && setNominals(d.codes)).catch(() => {});
  }, [v?.entityId]);

  const notesByWeek = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const n of v?.notes ?? []) m.set(n.week, [...(m.get(n.week) ?? []), `${n.label}: ${n.text}`]);
    return m;
  }, [v?.notes]);
  const startWeek = v?.settings.startWeek ?? 0;
  const months = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    for (const d of (v?.weeks ?? []).slice(startWeek)) { const m = monthOf(d); if (out.at(-1)?.label === m) out.at(-1)!.span++; else out.push({ label: m, span: 1 }); }
    return out;
  }, [v?.weeks, startWeek]);
  const gridRef = useGridHover();

  if (err && !v) return <p className="text-sm text-red-400">{err}</p>;
  if (!v) return <p className="text-sm" style={muted}>Opening…</p>;
  const edit = v.canEdit;
  const s = v.settings;
  const from = s.startWeek ?? 0;

  // delete a line straight from the sheet (16 Dec 2026), as well as from inside the line
  const delLine = async (l: { id: number; name: string }) => {
    if (!v || !(await confirmDialog(`Delete the line "${l.name}"? This can't be undone (Save as new version first to keep a copy).`, { danger: true, confirmLabel: "Delete" }))) return;
    const r = await send(`/api/finance/projections/versions/${v.id}/lines/${l.id}`, "DELETE");
    if (!r.ok) { setErr(r.error); return; }
    setErr(""); await load();
  };
  const openCellNote = (l: Line, week: number, el: HTMLElement) => {
    const b = el.getBoundingClientRect();
    const now = l.cellNotes?.[String(week)] ?? "";
    setCellEdit(null);
    setCellNote({ line: l.id, name: l.name, week, text: now, had: !!now, x: Math.min(b.left, window.innerWidth - 300), y: b.bottom + 4 > window.innerHeight - 190 ? Math.max(8, b.top - 190) : b.bottom + 4 });
  };
  const saveCellNote = async (text: string) => {
    if (!v || !cellNote) return;
    const r = await send(`/api/finance/projections/versions/${v.id}/lines/${cellNote.line}`, "PATCH", { cellNote: { week: cellNote.week, text } });
    if (!r.ok) { setErr(r.error); return; }
    setErr(""); setCellNote(null); await load();
  };
  // a note on one week, e.g. which shows are on (16 Dec 2026)
  const editWeekNote = async (week: number, now: string) => {
    if (!v) return;
    const text = await promptDialog(`Note for w/c ${fmtDate(v.weeks[week])}${now ? ` (now: "${now}")` : ""}. Leave it empty to remove the note.`, { confirmLabel: "Save", placeholder: "e.g. Jack and the Beanstalk get-in; Curious Incident week 3", optional: true });
    if (text === null) return;
    await saveSetting({ weekNote: { week, text } });
  };
  // move a line up or down within its section (16 Dec 2026)
  const moveLine = async (id: number, move: "up" | "down") => {
    if (!v) return;
    const r = await send(`/api/finance/projections/versions/${v.id}/lines/${id}`, "PATCH", { move });
    if (!r.ok) { setErr(r.error); return; }
    setErr(""); await load();
  };
  const saveSetting = async (body: Record<string, unknown>) => {
    const r = await send(`/api/finance/projections/versions/${v.id}`, "PATCH", body);
    if (!r.ok) { setErr(r.error); return; }
    setErr(""); await load();
  };
  const saveCell = async (next?: { line: number; week: number }) => {
    if (!cellEdit) return;
    const line = v.lines.find(l => l.id === cellEdit.line)!;
    const raw = cellEdit.value.replace(/[£,\s]/g, "");
    const amount = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(amount)) { setErr("Type a number"); return; }
    setCellEdit(next ? { ...next, value: String(line.amounts[next.week] || "") } : null);
    if (amount === line.amounts[cellEdit.week]) return;
    const r = await send(`/api/finance/projections/versions/${v.id}/lines/${line.id}`, "PATCH", { week: cellEdit.week, amount });
    if (!r.ok) { setErr(r.error); return; }
    setErr(""); await load();
  };
  const copy = async () => {
    const label = await promptDialog("Save a copy as a new version, so this one stays as it is. Its name:", { confirmLabel: "Save as new version", placeholder: "e.g. V9 or After the van" });
    if (label === null) return;
    const r = await send(`/api/finance/projections/versions/${v.id}/copy`, "POST", { label });
    if (!r.ok) { setErr(r.error); return; }
    onSaved(Number(r.data.versionId));
  };
  // sign-off (13 Dec 2026): admins only; it locks the version
  const signOff = async (on: boolean) => {
    if (on) {
      const note = await promptDialog(`Sign off ${v.label} as agreed? It's then locked: no one can change it until an admin unlocks it. A note (optional, e.g. "Sent to the bank"):`, { confirmLabel: "Sign off", placeholder: "optional", optional: true });
      if (note === null) return;
      await saveSetting({ signOff: true, note });
    } else {
      if (!(await confirmDialog(`Unlock ${v.label}? It stops being signed off, and people with edit access can change it again.`, { confirmLabel: "Unlock" }))) return;
      await saveSetting({ signOff: false });
    }
    onSaved(v.id); // the list shows the "signed off" badge
  };
  const rename = async () => {
    const label = await promptDialog(`New name for ${v.label}:`, { confirmLabel: "Rename", placeholder: v.label });
    if (label?.trim()) await saveSetting({ label });
  };

  const low = v.grid.lowest;
  const stickyL = "sticky left-0 z-10";
  const nameBg = { backgroundColor: "var(--psg-card-bg)" };
  const row = (label: React.ReactNode, amounts: number[], total: number | null, opts: { strong?: boolean; color?: (n: number) => string | undefined; italic?: boolean } = {}) => (
    <tr className="border-t" style={border}>
      <th scope="row" className={`${stickyL} px-3 py-1 text-left whitespace-nowrap ${opts.strong ? "font-semibold text-white" : "font-normal"} ${opts.italic ? "italic" : ""}`} style={nameBg}>{label}</th>
      <td className={`px-2 py-1 text-right whitespace-nowrap ${opts.strong ? "font-semibold text-white" : ""}`}>{total == null ? "" : whole(total)}</td>
      {amounts.map((n, i) => <td key={i} className={`px-1.5 py-1 text-right tabular-nums ${opts.strong ? "font-semibold" : ""}${ms(v.weeks, i, from)}`} style={{ color: opts.color?.(n) }}>{cell(n)}</td>)}
    </tr>
  );

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4 space-y-3" style={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-white font-semibold">{v.company} · Year to {fmtDate(v.yearEnd)} · {v.label}{v.main && <span className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(91,141,239,0.2)" }}>main</span>}{v.latest && <span className="ml-2 text-xs font-normal" style={muted}>latest</span>}</div>
            <div className="text-xs mt-1" style={muted}>{v.weeks.length - from} weeks from w/c {fmtDate(v.weeks[from])}{v.source ? ` · from ${v.source}` : ""} · saved {fmtDate(v.createdAt)}{v.by ? ` by ${v.by}` : ""}. Figures include VAT, as the workbook has them.</div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <a href={`/api/finance/projections/versions/${v.id}/export`} className={`${btn} border`} style={{ ...border, ...muted }}>Download Excel</a>
            <a href={`/api/finance/projections/versions/${v.id}/pdf`} target="_blank" rel="noopener" className={`${btn} border`} style={{ ...border, ...muted }}>Download PDF</a>
            {edit && <button type="button" onClick={() => void rename()} className={`${btn} border`} style={{ ...border, ...muted }}>Rename</button>}
            {v.mayEdit && <button type="button" onClick={() => void copy()} className={`${btn} text-white`} style={blue}>Save as new version</button>}
            {v.admin && !v.signed && <button type="button" onClick={() => void signOff(true)} className={`${btn} border`} style={{ ...border, color: "#4ade80" }}>Sign off</button>}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>{s.startsFrom ? `Cash on ${fmtDate(s.startsFrom)}` : "Cash at the start"}</div><div className="text-white text-lg font-semibold">{fmtMoney(s.openingBalance, { whole: true })}</div></div>
          <div className="rounded border p-2" style={card}>
            <div className="text-xs" style={muted}>Lowest point</div>
            <div className="text-lg font-semibold" style={{ color: low.amount < 0 ? red : "#fff" }}>{fmtMoney(low.amount, { whole: true })}</div>
            <div className="text-xs" style={muted}>w/c {v.weeks[low.week] ? fmtDate(v.weeks[low.week]) : "–"}</div>
          </div>
          <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Cash at the end</div><div className="text-lg font-semibold" style={{ color: v.grid.yearEnd < 0 ? red : "#fff" }}>{fmtMoney(v.grid.yearEnd, { whole: true })}</div></div>
          <div className="rounded border p-2" style={card}>
            <div className="text-xs" style={muted}>VAT paid in the year</div>
            <div className="text-white text-lg font-semibold">{v.grid.vat ? fmtMoney(v.grid.vat.total + (v.actual ? v.lines.filter(l => l.section === "tax" && l.nominalCode === "2202").reduce((t, l) => t + l.total, 0) : 0), { whole: true }) : "Typed lines"}</div>
            {v.grid.vat && v.grid.vat.later !== 0 && <div className="text-xs" style={muted}>{fmtMoney(v.grid.vat.later, { whole: true })} due after the year</div>}
          </div>
        </div>
        {v.signed && (
          <div className="rounded border px-3 py-2 text-sm flex flex-wrap items-center gap-3" style={{ borderColor: "rgba(74,222,128,0.4)", backgroundColor: "rgba(74,222,128,0.08)" }}>
            <span className="text-white">Signed off{v.signed.by ? ` by ${v.signed.by}` : ""} on {fmtDate(v.signed.at)}{v.signed.note ? `: ${v.signed.note}` : ""}. It&apos;s locked, so nothing in it can change.</span>
            {v.admin && <button type="button" className="text-xs underline" style={muted} onClick={() => void signOff(false)}>Unlock</button>}
          </div>
        )}
        {!v.signed && v.yearSigned && <p className="text-xs" style={muted}>{v.yearSigned} of this year is signed off, so the year&apos;s shared figures (last year end, staff rates, tax settings) are locked.</p>}
        {s.startsFrom && <p className="text-xs" style={muted}>This projection starts on {fmtDate(s.startsFrom)}: the weeks before w/c {v.weeks[s.startWeek] ? fmtDate(v.weeks[s.startWeek]) : "–"} aren&apos;t shown and count nothing (in the cash, the P&amp;L and the reports), and the cash at the start is the bank balance on that day.</p>}
        {v.actual && <p className="text-xs" style={muted}>The weeks to w/c {v.actual.through ? fmtDate(v.actual.through) : "–"} are the real money{v.actual.from ? ` (rolled in from ${v.actual.from})` : ""}; the weeks after are the projection. VAT in those weeks is the VAT really paid (on 2202).</p>}
        {low.amount < 0 && <p className="text-sm" style={{ color: red }} role="alert">Cash goes below £0: lowest {fmtMoney(low.amount, { whole: true })} in w/c {fmtDate(v.weeks[low.week])}.</p>}
        {tab === "cash" && <>
        <FollowOn id={v.id} canEdit={edit} follow={v.follow} onChanged={load} />
        <div className="flex flex-wrap gap-4 items-end text-sm">
          <label className="flex flex-col gap-1 text-xs" style={muted}>Projection starts on
            <span className="flex gap-2 items-center">
              <input type="date" className={inp} style={inpStyle} disabled={!edit} defaultValue={s.startsFrom ?? ""} key={s.startsFrom ?? "year"} onBlur={e => { if ((e.target.value || null) !== s.startsFrom) void saveSetting({ startsFrom: e.target.value || null }); }} />
              {s.startsFrom && edit && <button type="button" className="underline" onClick={() => void saveSetting({ startsFrom: null })}>Start with the year</button>}
            </span>
          </label>
          <MoneyField label={s.startsFrom ? `Cash on ${fmtDate(s.startsFrom)}` : "Cash at the start"} value={s.openingBalance} disabled={!edit || !!v.follow?.on} onSave={n => void saveSetting({ openingBalance: n })} />
          <label className="flex items-center gap-2 text-sm pb-1"><input type="checkbox" className="w-4 h-4" disabled={!edit} checked={s.vatWorked} onChange={e => void saveSetting({ vatWorked: e.target.checked })} /> Work out VAT each quarter</label>
          {s.vatWorked && <>
            <label className="flex flex-col gap-1 text-xs" style={muted}>VAT quarters end
              <select className={inp} style={inpStyle} disabled={!edit} value={s.vatStagger} onChange={e => void saveSetting({ vatStagger: Number(e.target.value) })}>
                {STAGGERS.map(o => <option key={o.v} value={o.v}>{o.t}</option>)}
              </select>
            </label>
            <MoneyField label="VAT owed at the start" value={s.openingVat} disabled={!edit || !!v.follow?.on} onSave={n => void saveSetting({ openingVat: n })} />
          </>}
        </div>
        <p className="text-xs" style={muted}>
          {s.vatWorked
            ? "The Hub works out each quarter's VAT (a sixth of VAT-able money in, less a sixth of VAT-able money out) and pays it a month and 7 days after the quarter ends; typed VAT lines are left out so it isn't counted twice. VAT owed at the start is paid with the quarter it belongs to."
            : "VAT comes from the typed VAT lines, as in the workbook."}
        </p>
        </>}
        {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
      </div>

      <div className="flex gap-1 border-b" style={border} role="tablist" aria-label="View">
        {([["cash", "Weekly cash"], ["pl", "P&L"], ["bs", "Balance sheet"], ["actual", "Actual so far"], ["tests", "Purchase tests"], ["whatif", "What if"]] as const).map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="px-3 py-1.5 text-sm -mb-px border-b-2"
            style={{ borderColor: tab === k ? "var(--psg-blue)" : "transparent", color: tab === k ? "#fff" : "var(--psg-muted)" }}>{t}</button>
        ))}
      </div>
      {tab === "pl" && <PLView v={v} onChanged={load} />}
      {tab === "bs" && <BSView v={v} onChanged={load} />}
      {tab === "actual" && <ActualsView v={v} dates={v.weeks} closing={v.grid.closing} onSaved={onSaved} />}
      {tab === "whatif" && <WhatIf id={v.id} />}
      {tab === "tests" && <PurchaseTests v={v} nominals={nominals} onNominal={addNominal} onChanged={load} />}

      {tab === "cash" && <>
      <div className="rounded-lg border overflow-auto max-h-[75vh]" style={card}>
        <table ref={gridRef} className="proj-grid text-xs border-separate border-spacing-0">
          <thead className="sticky top-0 z-20" style={nameBg}>
            <tr style={muted}>
              <th scope="col" rowSpan={3} className={`${stickyL} z-30 px-3 py-1 text-left font-medium min-w-[16rem] align-top`} style={nameBg}>Line<div className="font-normal text-[11px] mt-1">Week notes: the row under the dates{edit ? " (click one to add or change it)" : ""}</div></th>
              <th scope="col" rowSpan={3} className="px-2 py-1 text-right font-medium align-top">Year</th>
              {months.map((m, i) => <th key={i} scope="colgroup" colSpan={m.span} className="px-1.5 pt-1 text-left font-medium border-l" style={border}>{m.label}</th>)}
            </tr>
            <tr style={muted}>
              {v.weeks.map((d, i) => {
                const n = notesByWeek.get(i);
                return (
                  <th key={d} scope="col" className={`px-1.5 pb-1 text-right font-normal whitespace-nowrap${ms(v.weeks, i, from)}`} title={`${n ? n.join("\n") : `w/c ${fmtDate(d)}`}${v.actual && i < v.actual.weeks ? "\nReal money" : ""}`}
                    style={v.actual && i < v.actual.weeks ? { color: "#4ade80" } : undefined}>
                    {short(d)}{n && <span className="ml-0.5" style={{ color: "#fbbf24" }} aria-label={n.join("; ")}>•</span>}
                    {v.actual && i < v.actual.weeks && <span className="sr-only"> (real money)</span>}
                  </th>
                );
              })}
            </tr>
            <tr style={muted}>
              {v.weeks.map((d, i) => {
                const n = v.notes.filter(x => x.week === i);
                const mine = n.find(x => x.label === "Note");
                const text = n.map(x => x.text).join("; ");
                return (
                  <td key={d} className={`px-1 pb-1 align-top text-[10px] leading-tight${ms(v.weeks, i, from)}`} title={n.length ? n.map(x => `${x.label}: ${x.text}`).join("\n") : undefined}>
                    {edit ? (
                      <button type="button" onClick={() => void editWeekNote(i, mine?.text ?? "")} className="block w-20 text-left whitespace-normal break-words hover:underline" style={{ color: text ? "#fbbf24" : undefined }}
                        aria-label={`Note for w/c ${fmtDate(d)}${text ? `: ${text}` : ""}`}>{text ? (text.length > 40 ? `${text.slice(0, 40)}…` : text) : <span className="opacity-40">+ note</span>}</button>
                    ) : text ? <span className="block w-20 whitespace-normal break-words" style={{ color: "#fbbf24" }}>{text.length > 40 ? `${text.slice(0, 40)}…` : text}</span> : null}
                  </td>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {SECTIONS.map(sec => {
              const ls = v.lines.filter(l => l.section === sec);
              const total = v.grid.sections.find(x => x.section === sec)!;
              const ctLine = sec === "tax" ? v.grid.auto?.find(x => x.id === -1) : undefined;
              const vatRow = (sec === "tax" && v.grid.vat) || !!ctLine;
              if (!ls.length && !vatRow && !edit) return null;
              return [
                <tr key={`${sec}-h`}>
                  <th scope="rowgroup" className={`${stickyL} px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide`} style={{ ...nameBg, ...muted }}>
                    {SECTION_LABELS[sec]}
                    {edit && <button type="button" onClick={() => setEditing({ line: null, section: sec })} className="ml-2 normal-case font-normal underline" style={{ color: "#93c5fd" }}>+ Add a line</button>}
                  </th>
                  <td colSpan={v.weeks.length - from + 1} />
                </tr>,
                ...ls.map((l, li) => {
                  const rt = ruleText(l, v.lines);
                  return (
                    <tr key={l.id} className="border-t" style={{ ...border, opacity: l.replaced ? 0.45 : 1 }}>
                      <th scope="row" className={`${stickyL} px-3 py-1 text-left font-normal whitespace-nowrap max-w-[26rem] overflow-hidden text-ellipsis`} style={nameBg}
                        title={`${l.name} · ${l.nominalCode}${l.nominalName ? ` ${l.nominalName}` : ""}${l.part ? ` · ${l.part.name}` : ""}${l.note ? `\n\n${l.note}` : ""}`}>
                        {edit ? (
                          <button type="button" onClick={() => setEditing({ line: l, section: sec })} className="text-left text-white hover:underline">{l.name}</button>
                        ) : <span className="text-white">{l.name}</span>}
                        <span className="ml-1" style={muted}>{l.nominalCode}{v.parts.length > 1 && l.part ? ` · ${l.part.name}` : ""}</span>
                        {l.note && <span className="ml-1 rounded px-1" style={{ backgroundColor: "rgba(251,191,36,0.15)", color: "#fbbf24" }} title={l.note}>{l.note.length > 40 ? `${l.note.slice(0, 40)}…` : l.note}</span>}
                        {rt && <span className="ml-1 rounded px-1" style={{ backgroundColor: "rgba(91,141,239,0.15)", color: "#93c5fd" }}>{rt}</span>}
                        {l.replaced && <span className="ml-1" style={muted}>(left out: VAT is worked out)</span>}
                        {edit && ls.length > 1 && <>
                          <button type="button" disabled={li === 0} onClick={() => void moveLine(l.id, "up")} className="ml-2 disabled:opacity-30" style={muted} aria-label={`Move ${l.name} up`} title="Move up">↑</button>
                          <button type="button" disabled={li === ls.length - 1} onClick={() => void moveLine(l.id, "down")} className="ml-1 disabled:opacity-30" style={muted} aria-label={`Move ${l.name} down`} title="Move down">↓</button>
                        </>}
                        {edit && <button type="button" onClick={() => void delLine(l)} className="ml-2 text-red-400 hover:underline" aria-label={`Delete the line ${l.name}`} title="Delete this line">×</button>}
                      </th>
                      <td className="px-2 py-1 text-right whitespace-nowrap">{whole(l.total)}</td>
                      {l.amounts.map((n, i) => {
                        const typing = cellEdit?.line === l.id && cellEdit.week === i;
                        if (typing) return (
                          <td key={i} className={`p-0${ms(v.weeks, i, from)}`}>
                            <input autoFocus aria-label={`${l.name}, w/c ${fmtDate(v.weeks[i])}`} className="w-20 px-1 py-0.5 text-right text-xs text-white border rounded" style={inpStyle} inputMode="decimal"
                              value={cellEdit.value} onChange={e => setCellEdit({ ...cellEdit, value: e.target.value })}
                              onBlur={() => void saveCell()}
                              onKeyDown={e => {
                                if (e.key === "Escape") setCellEdit(null);
                                if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); void saveCell(i + 1 < v.weeks.length && !(e.shiftKey && i <= from) ? { line: l.id, week: i + (e.shiftKey ? -1 : 1) } : undefined); }
                              }} />
                          </td>
                        );
                        const canType = edit && l.rule === "typed";
                        const cn = l.cellNotes?.[String(i)];
                        return (
                          <td key={i} className={`relative px-1.5 py-1 text-right tabular-nums ${canType ? "cursor-text" : ""}${ms(v.weeks, i, from)}`}
                            onClick={canType ? () => setCellEdit({ line: l.id, week: i, value: n ? String(n) : "" }) : undefined}
                            onContextMenu={edit ? e => { e.preventDefault(); openCellNote(l, i, e.currentTarget); } : undefined}
                            title={cn ? `Note: ${cn}` : canType ? undefined : l.rule !== "typed" ? "Worked out by the line's rule" : undefined}
                            style={{ color: l.rule !== "typed" ? "#93c5fd" : undefined }}>
                            {cell(n)}
                            {cn && <button type="button" aria-label={`Note on ${l.name}, w/c ${fmtDate(v.weeks[i])}: ${cn}`}
                              onClick={e => { e.stopPropagation(); openCellNote(l, i, e.currentTarget.parentElement as HTMLElement); }}
                              className="absolute top-0 right-0 h-0 w-0" style={{ borderTop: "7px solid #fbbf24", borderLeft: "7px solid transparent" }} />}
                          </td>
                        );
                      })}
                    </tr>
                  );
                }),
                sec === "tax" && v.grid.vat ? <VatRow key={`${sec}-vat`} vat={v.grid.vat} weeks={v.weeks} from={from} /> : null,
                ctLine ? (
                  <tr key={`${sec}-ct`} className="border-t" style={border}>
                    <th scope="row" className={`${stickyL} px-3 py-1 text-left font-normal italic whitespace-nowrap`} style={nameBg}>
                      <span className="text-white">Last year&apos;s corporation tax</span> <span style={muted}>2110 · paid automatically{v.ct ? `, due ${fmtDate(v.ct.due)}` : ""}</span>
                    </th>
                    <td className="px-2 py-1 text-right whitespace-nowrap">{whole(ctLine.total)}</td>
                    {ctLine.amounts.map((n, i) => <td key={i} className={`px-1.5 py-1 text-right tabular-nums italic${ms(v.weeks, i, from)}`} style={{ color: "#93c5fd" }}>{cell(n)}</td>)}
                  </tr>
                ) : null,
                (ls.length > 0 || vatRow) ? <tr key={`${sec}-t`} className="border-t" style={border}>
                  <th scope="row" className={`${stickyL} px-3 py-1 text-left font-semibold`} style={{ ...nameBg, ...muted }}>Total {SECTION_LABELS[sec].toLowerCase()}</th>
                  <td className="px-2 py-1 text-right font-semibold text-white whitespace-nowrap">{whole(total.total)}</td>
                  {total.amounts.map((n, i) => <td key={i} className={`px-1.5 py-1 text-right tabular-nums font-semibold${ms(v.weeks, i, from)}`} style={muted}>{cell(n)}</td>)}
                </tr> : null,
              ];
            })}
            <tr><td colSpan={v.weeks.length - from + 2} className="pt-3" /></tr>
            {row("Money in", v.grid.moneyIn, v.grid.moneyIn.reduce((a, b) => a + b, 0), { strong: true })}
            {row("Money out", v.grid.moneyOut, v.grid.moneyOut.reduce((a, b) => a + b, 0), { strong: true })}
            {row("Net cash flow", v.grid.net, v.grid.net.reduce((a, b) => a + b, 0), { strong: true, color: n => (n < 0 ? red : undefined) })}
            {row("Cash at the start of the week", v.grid.opening, null)}
            {row("Cash at the end of the week", v.grid.closing, v.grid.yearEnd, { strong: true, color: n => (n < 0 ? red : "#fff") })}
          </tbody>
        </table>
      </div>
      {cellNote && <CellNotePopup note={cellNote} week={fmtDate(v.weeks[cellNote.week])} canEdit={edit} onSave={saveCellNote} onClose={() => setCellNote(null)} />}
      {edit && <p className="text-xs" style={muted}>Right-click any figure to add a note to it; a yellow corner means it has one (click the corner to read or change it). Click a week to change it (Enter or Tab moves on, Esc cancels). Blue figures come from the line&apos;s rule: click the line&apos;s name to change it.</p>}

      <HubFigures v={v} onChanged={load} />
      <StaffPlan v={v} onChanged={load} />
      </>}
      {editing && <LineEditor v={v} nominals={nominals} onNominal={addNominal} line={editing.line} section={editing.section} onClose={() => setEditing(null)} onDone={async () => { setEditing(null); await load(); }} />}
    </div>
  );
}

// the little pop-up for one cell's note (16 Dec 2026)
function CellNotePopup({ note, week, canEdit, onSave, onClose }: { note: { name: string; text: string; had: boolean; x: number; y: number }; week: string; canEdit: boolean; onSave: (t: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(note.text);
  const [busy, setBusy] = useState(false);
  const save = async (t: string) => { setBusy(true); await onSave(t); setBusy(false); };
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-label={`Note on ${note.name}, w/c ${week}`} className="fixed z-50 w-72 rounded-lg border p-3 shadow-xl space-y-2"
        style={{ left: Math.max(8, note.x), top: note.y, backgroundColor: "var(--psg-card-bg)", borderColor: "#fbbf24" }}
        onKeyDown={e => { if (e.key === "Escape") onClose(); if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canEdit) void save(text); }}>
        <p className="text-xs" style={{ color: "var(--psg-muted)" }}><span className="text-white font-medium">{note.name}</span>, w/c {week}</p>
        {canEdit ? (
          <textarea autoFocus rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} placeholder="e.g. Jack and the Beanstalk: second instalment"
            className="w-full rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-yellow-400" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
        ) : <p className="text-sm text-white whitespace-pre-wrap">{note.text}</p>}
        <div className="flex gap-2 justify-end">
          {canEdit && note.had && <button type="button" disabled={busy} onClick={() => void save("")} className="mr-auto px-2 py-1 rounded text-xs" style={{ color: "#f87171" }}>Remove</button>}
          <button type="button" onClick={onClose} className="px-2 py-1 rounded text-xs" style={{ color: "var(--psg-muted)" }}>{canEdit ? "Cancel" : "Close"}</button>
          {canEdit && <button type="button" disabled={busy || text.trim() === note.text} onClick={() => void save(text)} className="px-3 py-1 rounded text-xs font-medium text-black disabled:opacity-50" style={{ backgroundColor: "#fbbf24" }}>Save</button>}
        </div>
      </div>
    </>
  );
}

function VatRow({ vat, weeks, from }: { vat: NonNullable<Version["grid"]["vat"]>; weeks: string[]; from: number }) {
  const byWeek = new Map<number, Quarter[]>();
  for (const q of vat.quarters) if (q.week != null) byWeek.set(q.week, [...(byWeek.get(q.week) ?? []), q]);
  return (
    <tr className="border-t" style={border}>
      <th scope="row" className="sticky left-0 z-10 px-3 py-1 text-left font-normal italic whitespace-nowrap" style={{ backgroundColor: "var(--psg-card-bg)" }}>
        <span className="text-white">VAT, worked out</span> <span style={muted}>2202 · hover a week for the quarter</span>
      </th>
      <td className="px-2 py-1 text-right whitespace-nowrap">{whole(vat.total)}</td>
      {vat.amounts.map((n, i) => {
        const qs = byWeek.get(i);
        return <td key={i} className={`px-1.5 py-1 text-right tabular-nums italic${ms(weeks, i, from)}`} style={{ color: n < 0 ? "#4ade80" : "#93c5fd" }}
          title={qs ? qs.map(q => `Quarter to ${fmtDate(q.end)}: ${fmtMoney(q.owed)} ${q.owed < 0 ? "back" : "to pay"}, due ${fmtDate(q.due)}`).join("\n") : `w/c ${fmtDate(weeks[i])}`}>{cell(n)}</td>;
      })}
    </tr>
  );
}

function MoneyField({ label, value, disabled, onSave }: { label: string; value: number; disabled: boolean; onSave: (n: number) => void }) {
  const [text, setText] = useState(String(value || ""));
  // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the saved figure after a reload
  useEffect(() => { setText(String(value || "")); }, [value]);
  const commit = () => {
    const n = text.trim() === "" ? 0 : Number(text.replace(/[£,\s]/g, ""));
    if (Number.isFinite(n) && n !== value) onSave(n);
  };
  return (
    <label className="flex flex-col gap-1 text-xs" style={muted}>{label}
      <input className={`${inp} w-32 text-right`} style={inpStyle} inputMode="decimal" disabled={disabled} value={text} placeholder="0"
        onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </label>
  );
}

function LineEditor({ v, nominals, onNominal, line, section, onClose, onDone }: { v: Version; nominals: Nominal[]; onNominal: (n: Nominal) => void; line: Line | null; section: Section; onClose: () => void; onDone: () => Promise<void> }) {
  const rd = line?.ruleData;
  const [name, setName] = useState(line?.name ?? "");
  const [code, setCode] = useState(line?.nominalCode ?? "");
  const [part, setPart] = useState<number>(line?.part?.id ?? v.entityId);
  const [other, setOther] = useState<number | null>(line?.otherEntityId ?? null);
  const [vat, setVat] = useState<boolean | null>(line ? line.vat : null);
  const [note, setNote] = useState(line?.note ?? "");
  const [loanRate, setLoanRate] = useState(line?.loanRate != null ? String(line.loanRate) : "");
  const [loanOwed, setLoanOwed] = useState(line?.loanOwed != null ? String(line.loanOwed) : "");
  const isLoan = section === "debt" && /^23\d\d$/.test(code);
  const [rule, setRule] = useState<Line["rule"]>(line?.rule ?? "typed");
  const [amount, setAmount] = useState(rd && "amount" in rd ? String(rd.amount) : "");
  const [every, setEvery] = useState<Every>(rd && "every" in rd ? rd.every : "month");
  const [from, setFrom] = useState(rd && "from" in rd ? rd.from : 0);
  const [to, setTo] = useState<number | null>(rd && "every" in rd ? rd.to : null);
  const [pct, setPct] = useState(rd && "pct" in rd ? String(rd.pct) : "");
  const [of, setOf] = useState<number[]>(rd && "of" in rd ? rd.of : []);
  const [exVat, setExVat] = useState(rd && "exVat" in rd ? rd.exVat : true);
  const [kind, setKind] = useState<StaffKind>(rd && "kind" in rd ? rd.kind : "wages");
  const [who, setWho] = useState<"all" | "part">(rd && "who" in rd ? rd.who : "all");
  const [later, setLater] = useState(rd && "later" in rd ? rd.later : false);
  const [fill, setFill] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fits = useMemo(() => nominals.filter(n => codeFits(section, n.code) || n.code === code), [nominals, section, code]);
  const others = v.lines.filter(l => l.id !== line?.id);

  const ruleBody = () => rule === "repeat"
    ? { rule, data: { amount: Number(amount), every, from, to } }
    : rule === "percent" ? { rule, data: { of, pct: Number(pct), exVat } }
    : rule === "staff" ? { rule, data: { kind, who, later: kind !== "wages" && later } } : { rule: "typed" };

  const save = async () => {
    setBusy(true); setErr("");
    let lineId = line?.id;
    const base = `/api/finance/projections/versions/${v.id}/lines`;
    if (!lineId) {
      const r = await send(base, "POST", { section, name, nominalCode: code, partEntityId: part, note, ...(vat == null ? {} : { vat }) });
      if (r.ok && other != null) await send(`${base}/${r.data.id}`, "PATCH", { otherEntityId: other });
      if (!r.ok) { setBusy(false); setErr(r.error); return; }
      lineId = Number(r.data.id);
    }
    const body: Record<string, unknown> = line ? { name, nominalCode: code, partEntityId: part, vat, otherEntityId: other, note } : {};
    // a loan repayment's rate and what's owed at the start (both blank: no split)
    const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/[£,%\s]/g, "")));
    if (isLoan) Object.assign(body, { loanRate: num(loanRate), loanOwed: num(loanOwed) });
    else if (line?.loanRate != null || line?.loanOwed != null) Object.assign(body, { loanRate: null, loanOwed: null });
    if (line?.rule !== rule || rule !== "typed") Object.assign(body, ruleBody());
    if (rule === "typed" && fill.trim() !== "") {
      if (line && line.rule !== "typed") { const r0 = await send(`${base}/${lineId}`, "PATCH", { rule: "typed" }); if (!r0.ok) { setBusy(false); setErr(r0.error); return; } delete body.rule; }
      body.amounts = v.weeks.map(() => Number(fill.replace(/[£,\s]/g, "")) || 0);
    }
    if (Object.keys(body).length) {
      const r = await send(`${base}/${lineId}`, "PATCH", body);
      if (!r.ok) { setBusy(false); setErr(line ? r.error : `The line was added, but: ${r.error}`); if (!line) await onDone(); return; }
    }
    setBusy(false);
    await onDone();
  };
  const del = async () => {
    if (!line || !(await confirmDialog(`Delete the line "${line.name}"? This can't be undone (Save as new version first to keep a copy).`, { danger: true, confirmLabel: "Delete" }))) return;
    const r = await send(`/api/finance/projections/versions/${v.id}/lines/${line.id}`, "DELETE");
    if (!r.ok) { setErr(r.error); return; }
    await onDone();
  };
  const weekOpts = v.weeks.map((d, i) => (i < (v.settings.startWeek ?? 0) ? null : <option key={i} value={i}>w/c {fmtDate(d)}</option>));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.6)" }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={e => { if (e.key === "Escape") onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={line ? `Change ${line.name}` : "Add a line"} className="w-full max-w-lg rounded-lg border p-5 space-y-3 max-h-[90vh] overflow-y-auto" style={{ ...card, backgroundColor: "var(--psg-dark-bg)" }}>
        <div className="text-white font-semibold">{line ? `Change ${line.name}` : `Add a line to ${SECTION_LABELS[section]}`}</div>
        <label className="flex flex-col gap-1 text-xs" style={muted}>Name
          <input autoFocus className={inp} style={inpStyle} value={name} onChange={e => setName(e.target.value)} maxLength={80} />
        </label>
        <label className="flex flex-col gap-1 text-xs" style={muted}>Sage code
          <select className={inp} style={inpStyle} value={code} onChange={e => setCode(e.target.value)}>
            {!code && <option value="">Choose…</option>}
            {fits.map(n => <option key={n.code} value={n.code}>{n.code} {n.name}</option>)}
          </select>
        </label>
        {v.canEdit && <NewSageCode entityId={v.entityId} fits={c => codeFits(section, c)} range={SECTION_RANGE[section] ?? "any code"} onAdded={n => { onNominal(n); setCode(n.code); }} />}
        {v.parts.length > 1 && (
          <label className="flex flex-col gap-1 text-xs" style={muted}>Part of the company
            <select className={inp} style={inpStyle} value={part} onChange={e => setPart(Number(e.target.value))}>
              {v.parts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4" checked={vat ?? section !== "tax"} onChange={e => setVat(e.target.checked)} /> Figures include VAT at 20%</label>
        <label className="flex flex-col gap-1 text-xs" style={muted}>Note (optional: what this money is, who from, how it was worked out)
          <textarea className={inp} style={inpStyle} rows={3} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Jack and the Beanstalk PM fee: 3 stages, last on opening night" />
        </label>
        {isLoan && (
          <div className="space-y-1">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs" style={muted}>Interest rate (% a year)
                <input className={`${inp} text-right`} style={inpStyle} inputMode="decimal" value={loanRate} onChange={e => setLoanRate(e.target.value)} placeholder={line?.loanCarry ? `${line.loanCarry.rate} (last year)` : "none"} />
              </label>
              <label className="flex flex-col gap-1 text-xs" style={muted}>Owed at the start of the year (£)
                <input className={`${inp} text-right`} style={inpStyle} inputMode="decimal" value={loanOwed} onChange={e => setLoanOwed(e.target.value)} placeholder={line?.loanCarry ? `${Math.round(line.loanCarry.owed)} (last year end)` : "none"} />
              </label>
            </div>
            <p className="text-xs" style={muted}>With both filled in, each repayment pays the interest built up first (in the P&amp;L as {"7903"} Loan interest paid); the rest comes off the loan. Cash doesn&apos;t change.{line?.loanCarry && <> Left blank, this year carries on from last year&apos;s &quot;{line.loanCarry.from}&quot;: what it owed at the year end, at its rate.</>}</p>
          </div>
        )}
        {!!v.groupCompanies?.length && (
          <label className="flex flex-col gap-1 text-xs" style={muted}>Money {section === "income" || section === "other_in" ? "from" : "to"} another company in the group (left out of the whole group&apos;s P&amp;L)
            <select className={inp} style={inpStyle} value={other ?? ""} onChange={e => setOther(e.target.value === "" ? null : Number(e.target.value))}>
              <option value="">No: outside the group</option>
              {v.groupCompanies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}

        <fieldset className="space-y-2">
          <legend className="text-xs mb-1" style={muted}>How it&apos;s worked out</legend>
          {([["typed", "Typed week by week"], ["repeat", "The same amount repeating"], ["percent", "A percentage of other lines"], ["staff", "From the staff plan (wages, NI or pension)"]] as const).map(([k, t]) => (
            <label key={k} className="flex items-center gap-2 text-sm"><input type="radio" name="rule" checked={rule === k} onChange={() => setRule(k)} /> {t}</label>
          ))}
        </fieldset>

        {rule === "typed" && (
          <label className="flex flex-col gap-1 text-xs" style={muted}>Set every week to (optional)
            <input className={`${inp} w-32 text-right`} style={inpStyle} inputMode="decimal" value={fill} onChange={e => setFill(e.target.value)} placeholder="leave as it is" />
          </label>
        )}
        {rule === "repeat" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs" style={muted}>Amount (£)
              <input className={`${inp} text-right`} style={inpStyle} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-xs" style={muted}>How often
              <select className={inp} style={inpStyle} value={every} onChange={e => setEvery(e.target.value as Every)}>
                <option value="week">Every week</option><option value="month">Every month (its first week)</option>
                <option value="quarter">Every quarter (every 3rd month)</option><option value="year">Once</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs" style={muted}>{every === "year" ? "Week" : "From"}
              <select className={inp} style={inpStyle} value={from} onChange={e => setFrom(Number(e.target.value))}>{weekOpts}</select>
            </label>
            {every !== "year" && (
              <label className="flex flex-col gap-1 text-xs" style={muted}>To
                <select className={inp} style={inpStyle} value={to ?? ""} onChange={e => setTo(e.target.value === "" ? null : Number(e.target.value))}>
                  <option value="">The end of the year</option>{weekOpts}
                </select>
              </label>
            )}
          </div>
        )}
        {rule === "percent" && (
          <div className="space-y-2">
            <label className="flex flex-col gap-1 text-xs" style={muted}>Percentage
              <input className={`${inp} w-28 text-right`} style={inpStyle} inputMode="decimal" value={pct} onChange={e => setPct(e.target.value)} placeholder="e.g. 94" />
            </label>
            <div className="text-xs" style={muted}>Of these lines</div>
            <div className="max-h-48 overflow-y-auto rounded border p-2 space-y-1" style={border}>
              {SECTIONS.map(sec => {
                const ls = others.filter(l => l.section === sec);
                if (!ls.length) return null;
                return (
                  <div key={sec}>
                    <div className="text-[11px] uppercase tracking-wide mt-1" style={muted}>{SECTION_LABELS[sec]}</div>
                    {ls.map(l => (
                      <label key={l.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={of.includes(l.id)} onChange={e => setOf(o => (e.target.checked ? [...o, l.id] : o.filter(x => x !== l.id)))} /> {l.name}
                      </label>
                    ))}
                  </div>
                );
              })}
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={exVat} onChange={e => setExVat(e.target.checked)} /> Take the VAT off first (÷ 1.2) for lines that include VAT</label>
          </div>
        )}
        {rule === "staff" && (
          <div className="space-y-2">
            <label className="flex flex-col gap-1 text-xs" style={muted}>Which
              <select className={inp} style={inpStyle} value={kind} onChange={e => setKind(e.target.value as StaffKind)}>
                <option value="wages">Wages</option><option value="ni">Employer NI (less the Employment Allowance)</option><option value="pension">Pension</option>
              </select>
            </label>
            {v.parts.length > 1 && (
              <fieldset className="space-y-1">
                <legend className="text-xs" style={muted}>Whose</legend>
                <label className="flex items-center gap-2 text-sm"><input type="radio" name="who" checked={who === "all"} onChange={() => setWho("all")} /> Everyone {v.company} employs</label>
                <label className="flex items-center gap-2 text-sm"><input type="radio" name="who" checked={who === "part"} onChange={() => setWho("part")} /> Only people employed by {v.parts.find(p => p.id === part)?.name ?? "this line's part"}</label>
              </fieldset>
            )}
            {kind !== "wages" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={later} onChange={e => setLater(e.target.checked)} /> Paid the month after (by the 22nd), not with the wages</label>}
            <p className="text-xs" style={muted}>Wages are paid in each month&apos;s last week. Set people, pay and rates in the staff plan below the grid.</p>
          </div>
        )}
        {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
        <div className="flex flex-wrap gap-2 justify-between pt-1">
          <div className="flex gap-2">
            <button type="button" disabled={busy || !name.trim() || !code} onClick={() => void save()} className={`${btn} text-white disabled:opacity-50`} style={blue}>{busy ? "Saving…" : line ? "Save" : "Add the line"}</button>
            <button type="button" onClick={onClose} className={`${btn} border`} style={{ ...border, ...muted }}>Cancel</button>
          </div>
          {line && <button type="button" onClick={() => void del()} className={`${btn} text-red-400`}>Delete the line</button>}
        </div>
      </div>
    </div>
  );
}

type Group = {
  yearEnd: string; dates: string[]; net: number[]; closing: number[]; lowest: { week: number; amount: number }; opening: number;
  companies: { entityId: number; name: string; label: string; net: number[]; closing: number[]; opening: number; yearEnd: number; lowest: { week: number; amount: number } }[];
  missing: string[];
  pl: PL; bs: GroupBS; summary: GroupSummary[]; nominalNames: Record<string, string>; inter?: InterPair[]; relief?: Relief;
};

export function GroupView({ years }: { years: string[] }) {
  const [ye, setYe] = useState(years[0] ?? "");
  const [g, setG] = useState<Group | null>(null);
  const [err, setErr] = useState("");
  const [gt, setGt] = useState<"cash" | "pl" | "bs">("cash");
  useEffect(() => {
    if (!ye) return;
    let live = true;
    void fetch(`/api/finance/projections/group?yearEnd=${ye}`).then(async r => {
      if (!live) return;
      if (!r.ok) { setErr("Couldn't add the group up."); return; }
      setErr(""); setG(await r.json());
    }).catch(() => live && setErr("Couldn't add the group up."));
    return () => { live = false; };
  }, [ye]);
  const groupRef = useGridHover();
  if (!years.length) return <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>No projections yet.</p>;
  const nameBg = { backgroundColor: "var(--psg-card-bg)" };
  const line = (label: string, a: number[], strong = false) => (
    <tr className="border-t" style={border}>
      <th scope="row" className={`sticky left-0 z-10 px-3 py-1 text-left whitespace-nowrap ${strong ? "font-semibold text-white" : "font-normal"}`} style={nameBg}>{label}</th>
      {a.map((n, i) => <td key={i} className={`px-1.5 py-1 text-right tabular-nums ${strong ? "font-semibold" : ""}`} style={{ color: n < 0 ? red : strong ? "#fff" : undefined }}>{cell(n)}</td>)}
    </tr>
  );
  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4 space-y-3" style={card}>
        <div className="flex flex-wrap items-end gap-3 justify-between">
          <div className="text-white font-semibold">Whole group</div>
          <div className="flex flex-wrap items-end gap-3">
            {(() => {
              // 14 Dec 2026: the group review pack for each quarter that's over
              const today = new Date().toISOString().slice(0, 10);
              const done = ye ? quartersOf(ye).filter(q => q.end < today) : [];
              return done.length > 0 && (
                <div className="flex flex-col gap-1 text-xs" style={muted}>Group review pack (PDF)
                  <div className="flex gap-1">
                    {done.map(q => <a key={q.quarter} href={`/api/finance/projections/group/pack?yearEnd=${ye}&quarter=${q.quarter}`} target="_blank" rel="noreferrer" className="px-2 py-1 rounded border text-xs" style={{ ...border, color: "#fff" }} title={`Quarter ${q.quarter}: ${fmtDate(q.start)} to ${fmtDate(q.end)}`}>Q{q.quarter}</a>)}
                  </div>
                </div>
              );
            })()}
            {ye && g && g.companies.length > 0 && (
              // 15 Dec 2026: the whole year for the group, any time (like each company's PDF)
              <a href={`/api/finance/projections/group/report?yearEnd=${ye}`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded border text-xs" style={{ ...border, color: "#fff" }}>Group report (PDF)</a>
            )}
            <label className="flex flex-col gap-1 text-xs" style={muted}>Year
              <select className={inp} style={inpStyle} value={ye} onChange={e => setYe(e.target.value)}>{years.map(y => <option key={y} value={y}>Year to {fmtDate(y)}</option>)}</select>
            </label>
          </div>
        </div>
        {err && <p className="text-sm text-red-400">{err}</p>}
        {g && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
              <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Cash at the start</div><div className="text-white text-lg font-semibold">{fmtMoney(g.opening, { whole: true })}</div></div>
              <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Lowest point</div><div className="text-lg font-semibold" style={{ color: g.lowest.amount < 0 ? red : "#fff" }}>{fmtMoney(g.lowest.amount, { whole: true })}</div><div className="text-xs" style={muted}>w/c {g.dates[g.lowest.week] ? fmtDate(g.dates[g.lowest.week]) : "–"}</div></div>
              <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Cash at the end</div><div className="text-white text-lg font-semibold">{fmtMoney(g.closing.at(-1) ?? g.opening, { whole: true })}</div></div>
            </div>
            <p className="text-xs" style={muted}>
              Each company&apos;s main version: {g.companies.map(c => `${c.name} ${c.label}`).join(" · ") || "none yet"}.
              {" "}Lines marked as money between the companies are left out of the group&apos;s P&amp;L sales and costs; the cash is each company&apos;s real cash.
            </p>
          </>
        )}
      </div>
      {g && (
        <div className="flex gap-1 border-b" style={border} role="tablist" aria-label="Whole group">
          {([["cash", "Weekly cash"], ["pl", "P&L"], ["bs", "Balance sheet"]] as const).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={gt === k} onClick={() => setGt(k)} className="px-3 py-2 text-sm -mb-px border-b-2"
              style={{ borderColor: gt === k ? "var(--psg-blue)" : "transparent", color: gt === k ? "#fff" : "var(--psg-muted)" }}>{t}</button>
          ))}
        </div>
      )}
      {g && gt === "pl" && g.pl && <GroupPL pl={g.pl} summary={g.summary} names={g.nominalNames} inter={g.inter} relief={g.relief} />}
      {g && gt === "bs" && g.bs && <GroupBSView bs={g.bs} summary={g.summary} />}
      {g && gt === "cash" && g.dates.length > 0 && (
        <div className="rounded-lg border overflow-auto max-h-[75vh]" style={card}>
          <table ref={groupRef} className="proj-grid text-xs border-separate border-spacing-0">
            <thead className="sticky top-0 z-20" style={nameBg}><tr style={muted}>
              <th scope="col" className="sticky left-0 z-30 px-3 py-1 text-left font-medium min-w-[14rem]" style={nameBg}>Company</th>
              {g.dates.map(d => <th key={d} scope="col" className="px-1.5 py-1 text-right font-normal whitespace-nowrap">{short(d)}</th>)}
            </tr></thead>
            <tbody>
              {g.companies.map(c => [
                <tr key={`${c.entityId}-h`}><th scope="rowgroup" className="sticky left-0 z-10 px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide" style={{ ...nameBg, ...muted }}>{c.name} · {c.label}</th><td colSpan={g.dates.length} /></tr>,
                <GroupLines key={c.entityId} c={c} line={line} />,
              ])}
              <tr><td colSpan={g.dates.length + 1} className="pt-3" /></tr>
              {line("Group net cash flow", g.net, true)}
              {line("Group cash at the end of the week", g.closing, true)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function GroupLines({ c, line }: { c: Group["companies"][number]; line: (label: string, a: number[], strong?: boolean) => React.ReactNode }) {
  return <>{line("Net cash flow", c.net)}{line("Cash at the end of the week", c.closing)}</>;
}
