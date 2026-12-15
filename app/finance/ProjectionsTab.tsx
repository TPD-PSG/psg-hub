"use client";
// Finance › Projections (12 Dec 2026, stage 1): each company's projections by financial year, moved in
// from the projection workbooks. Import a workbook, check the Sage code each line is matched to (by its
// name; the workbook's own codes are older than Sage's), then it's saved as a new version. A version
// shows its lines by Sage code and part of the company, and the staff plan (pay only with See salaries).
// Stage 2 (13 Dec 2026): a version opens as the weekly cash grid (ProjectionsCash.tsx), and "Whole group"
// adds up each company's newest version. Stage 7 (13 Dec 2026): Compare versions on each year (ProjectionsCompare.tsx).
// 13 Dec 2026: "+ New Sage code…" in each import line's picker (ProjectionsSageCode.tsx). P&L, balance sheet and purchase tests come later (docs/PROJECTIONS_PLAN.md).
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { YearsAtAGlance } from "./ProjectionsYears";
import { RollingYear } from "./ProjectionsRolling";
import { QuarterReviews } from "./ProjectionsReviews";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate, fmtMoney } from "@/lib/format";
import { SECTION_LABELS, codeFits, type Section } from "@/lib/projectionsCore";
import { GroupView, VersionView } from "./ProjectionsCash";
import { CompareVersions } from "./ProjectionsCompare";
import { NewSageCode, SECTION_RANGE } from "./ProjectionsSageCode";

type Company = { id: number; name: string; label: string; parts: { id: number; name: string }[] };
type VersionRow = { id: number; number: number; label: string; source: string | null; createdAt: string; by: string | null; lines: number; staff: number; signed?: boolean; real?: boolean };
type List = { companies: Company[]; canEdit: boolean; seeSalaries: boolean; projections: { id: number; entityId: number; yearEnd: string; mainId: number | null; mainMarked: boolean; versions: VersionRow[] }[] };
type Sugg = { code: string | null; how: "remembered" | "name" | "guess" | "none" };
type PLine = { row: number; section: Section; dir: string; label: string; workbookCode: string | null; total: number; suggestion: Sugg; code: string | null; skip: boolean; part: number | null };
type Preview = {
  fileName: string; workbookCompany: string | null; entityId: number | null; guessedEntityId: number | null; companies: Company[]; parts: { id: number; name: string }[];
  yearEnd: string; firstWeek: string; weeks: number; label: string | null; versions: { number: number; label: string }[]; datesMoved: string | null;
  lines: PLine[]; notes: number; staff: { count: number; oldRate: number; companies: string[] }; nominals: { code: string; name: string }[];
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium";
const whole = (n: number) => (n ? fmtMoney(n, { whole: true }) : "–");
const yearLabel = (ye: string) => `Year to ${fmtDate(ye)}`;
const HOW: Record<Sugg["how"], { text: string; color: string }> = {
  remembered: { text: "Remembered from last import", color: "var(--psg-muted)" },
  name: { text: "Name matches", color: "var(--psg-muted)" },
  guess: { text: "A guess – check it", color: "#fbbf24" },
  none: { text: "No good match", color: "#f87171" },
};
const readFile = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

export default function ProjectionsTab() {
  const [list, setList] = useState<List | null>(null);
  const [err, setErr] = useState("");
  const [company, setCompany] = useState<number | "group" | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [comparing, setComparing] = useState<number | null>(null);
  const [glance, setGlance] = useState(false);
  const [ahead, setAhead] = useState(false);
  const [reviews, setReviews] = useState<number | null>(null);
  const [imp, setImp] = useState<{ file: string; preview: Preview; choices: Record<number, string>; parts: Record<number, number> } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/finance/projections").catch(() => null);
    if (!r?.ok) { setErr("Couldn't load the projections."); return; }
    const d: List = await r.json();
    setErr(""); setList(d);
    setCompany(c => c ?? d.projections[0]?.entityId ?? d.companies[0]?.id ?? null);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list once
  useEffect(() => { void load(); }, [load]);

  const preview = async (file: string, fileName: string, entityId: number | null, choices: Record<number, string>, parts: Record<number, number>) => {
    setBusy(true);
    const r = await fetch("/api/finance/projections/import", { method: "POST", body: JSON.stringify({ file, fileName, entityId, choices, parts }) }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { setErr(d?.error ?? "Couldn't read that workbook."); return; }
    setErr("");
    setImp({ file, preview: d, choices, parts });
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) { setErr("Choose the workbook saved as .xlsx"); return; }
    setOpen(null);
    void preview(await readFile(f), f.name, null, {}, {});
  };

  const save = async () => {
    if (!imp) return;
    const p = imp.preview;
    const choices = Object.fromEntries(p.lines.map(l => [l.row, imp.choices[l.row] ?? (l.skip ? "skip" : l.code ?? "")]).filter(([, v]) => v));
    setBusy(true);
    const r = await fetch("/api/finance/projections/import", { method: "POST", body: JSON.stringify({ file: imp.file, fileName: p.fileName, entityId: p.entityId, choices, parts: imp.parts, apply: true }) }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { setErr(d?.error ?? "Couldn't import it."); return; }
    setErr(""); setImp(null); setCompany(p.entityId); await load(); setOpen(d.versionId);
  };

  const makeMain = async (v: VersionRow, on: boolean) => {
    const r = await fetch(`/api/finance/projections/versions/${v.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ makeMain: on }) }).catch(() => null);
    if (!r?.ok) { setErr("Couldn't change the main version."); return; }
    await load();
  };
  const del = async (v: VersionRow) => {
    if (!(await confirmDialog(`Delete version ${v.label}? This can't be undone.`, { danger: true, confirmLabel: "Delete" }))) return;
    const r = await fetch(`/api/finance/projections/versions/${v.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { setErr("Couldn't delete it."); return; }
    if (open === v.id) setOpen(null);
    await load();
  };

  const years = list?.projections.filter(p => p.entityId === company) ?? [];
  // Start next year (15 Dec 2026): offered on a year when the company has no year after it yet
  const DAYMS = 86400e3;
  const hasNext = (y: List["projections"][number]) => years.some(o => { const d = (Date.parse(o.yearEnd) - Date.parse(y.yearEnd)) / DAYMS; return d > 0 && d < 430; });
  const startNext = async (y: List["projections"][number]) => {
    const main = y.versions.find(v => v.id === y.mainId) ?? y.versions[0];
    if (!main || !(await confirmDialog(`Start next year from ${yearLabel(y.yearEnd)}, ${main.label}? Next year gets this version's lines and rules moved on a year, and the staff plan on this year's pay. Its cash, VAT owed and balance sheet at the start follow on from this year, and keep up when this year changes. Week notes and purchase ideas aren't copied.`, { confirmLabel: "Start next year" }))) return;
    setBusy(true);
    const r = await fetch("/api/finance/projections/next-year", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectionId: y.id }) }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { setErr(d?.error ?? "Couldn't start next year."); return; }
    setErr(""); await load(); setOpen(d.versionId);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Company">
          {(list?.projections.length ?? 0) > 0 && (list?.companies.length ?? 0) > 1 && (
            <button type="button" onClick={() => { setCompany("group"); setOpen(null); setImp(null); }} aria-pressed={company === "group"} className="px-3 py-1 rounded text-xs"
              style={{ backgroundColor: company === "group" ? "rgba(91,141,239,0.2)" : "transparent", color: company === "group" ? "#fff" : "var(--psg-muted)" }}>Whole group</button>
          )}
          {(list?.companies ?? []).map(c => (
            <button key={c.id} type="button" onClick={() => { setCompany(c.id); setOpen(null); setComparing(null); }} aria-pressed={company === c.id} className="px-3 py-1 rounded text-xs"
              style={{ backgroundColor: company === c.id ? "rgba(91,141,239,0.2)" : "transparent", color: company === c.id ? "#fff" : "var(--psg-muted)" }}>{c.label}</button>
          ))}
        </div>
        {list?.canEdit && (
          <label className={`${btn} cursor-pointer text-white`} style={{ backgroundColor: "var(--psg-blue)" }}>
            {busy ? "Reading…" : "Import a workbook"}
            <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" disabled={busy} onChange={e => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        )}
      </div>
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}

      {company === "group" && !imp ? (
        <>
          {!!list?.projections.length && <button type="button" className="text-xs underline" style={muted} onClick={() => setAhead(a => !a)}>{ahead ? "Hide the next 12 months" : "Next 12 months"}</button>}
          {ahead && !!list?.projections.length && <RollingYear entityId="all" />}
          <GroupView years={[...new Set(list?.projections.map(p => p.yearEnd) ?? [])].sort()} />
        </>
      ) : imp ? (
        <ImportPanel imp={imp} busy={busy} onCancel={() => setImp(null)} onSave={save}
          setChoice={(row, v) => setImp(s => s && { ...s, choices: { ...s.choices, [row]: v } })}
          setPart={(row, v) => setImp(s => s && { ...s, parts: { ...s.parts, [row]: v } })}
          addNominal={n => setImp(s => s && { ...s, preview: { ...s.preview, nominals: [...s.preview.nominals.filter(x => x.code !== n.code), n].sort((x, y) => x.code.localeCompare(y.code)) } })}
          setCompany={id => void preview(imp.file, imp.preview.fileName, id, imp.choices, {})} />
      ) : (
        <>
          {years.length > 0 && typeof company === "number" && (
            <div className="flex flex-wrap gap-4">
              {years.length > 1 && <button type="button" className="text-xs underline" style={muted} onClick={() => setGlance(g => !g)}>{glance ? "Hide years at a glance" : "Years at a glance"}</button>}
              <button type="button" className="text-xs underline" style={muted} onClick={() => setAhead(a => !a)}>{ahead ? "Hide the next 12 months" : "Next 12 months"}</button>
            </div>
          )}
          {ahead && years.length > 0 && typeof company === "number" && <RollingYear key={company} entityId={company} />}
          {glance && years.length > 1 && typeof company === "number" && <YearsAtAGlance key={company} entityId={company} onOpen={id => { setOpen(id); setComparing(null); }} />}
          {list && !years.length && (
            <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>
              No projections for this company yet.{list.canEdit ? " Import its projections workbook to start." : ""}
            </p>
          )}
          {years.map(y => (
            <div key={y.id} className="rounded-lg border" style={card}>
              <div className="px-4 py-2 flex items-center gap-3">
                <span className="text-sm font-semibold text-white">{yearLabel(y.yearEnd)}</span>
                {y.versions.length > 1 && <button type="button" className="text-xs underline" style={muted} onClick={() => { setComparing(comparing === y.id ? null : y.id); setOpen(null); }}>{comparing === y.id ? "Stop comparing" : "Compare versions"}</button>}
                <button type="button" className="text-xs underline" style={muted} onClick={() => setReviews(reviews === y.id ? null : y.id)}>{reviews === y.id ? "Hide quarterly reviews" : "Quarterly reviews"}</button>
                {list?.canEdit && y.versions.length > 0 && !hasNext(y) && (
                  <button type="button" disabled={busy} onClick={() => void startNext(y)} className="ml-auto px-2.5 py-1 rounded text-xs font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Start next year</button>
                )}
              </div>
              {y.versions.length > 1 && <p className="px-4 pb-1 text-xs" style={muted}>The <b>main</b> version is the one the whole group adds up, the year after follows on from, and the weekly alerts watch. Until you mark one, it&apos;s the newest.</p>}
              {reviews === y.id && <div className="px-4 pb-3"><QuarterReviews projectionId={y.id} onOpenVersion={async vid => { await load(); setOpen(vid); }} /></div>}
              {comparing === y.id && <div className="px-4 pb-3"><CompareVersions versions={y.versions} onClose={() => setComparing(null)} /></div>}
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="text-xs text-left" style={muted}>
                  <th scope="col" className="px-4 py-1.5 font-medium">Version</th><th scope="col" className="px-2 py-1.5 font-medium">From</th>
                  <th scope="col" className="px-2 py-1.5 font-medium">Saved</th><th scope="col" className="px-2 py-1.5 font-medium text-right">Lines</th>
                  <th scope="col" className="px-2 py-1.5 font-medium text-right">Staff rows</th><th scope="col" className="px-4 py-1.5"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody>
                  {y.versions.map((v, i) => (
                    <tr key={v.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <th scope="row" className="px-4 py-1.5 text-left font-medium text-white">{v.label}
                        {y.mainId === v.id && <span className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(91,141,239,0.2)", color: "#fff" }} title={y.mainMarked ? "Marked as the main version" : "The newest, so the main version until one is marked"}>main</span>}
                        {v.signed && <span className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(74,222,128,0.15)", color: "#4ade80" }} title="Signed off by an admin, so it's locked">signed off</span>}
                        {i === 0 && <span className="ml-2 text-xs font-normal" style={muted}>latest</span>}</th>
                      <td className="px-2 py-1.5" style={muted}><div className="truncate max-w-[16rem]" title={v.source ?? undefined}>{v.source ?? "Made in the Hub"}</div></td>
                      <td className="px-2 py-1.5" style={muted}><div className="whitespace-nowrap">{fmtDate(v.createdAt)}</div>{v.by && <div className="text-xs truncate max-w-[10rem]">{v.by}</div>}</td>
                      <td className="px-2 py-1.5 text-right">{v.lines}</td><td className="px-2 py-1.5 text-right">{v.staff}</td>
                      <td className="px-4 py-1.5 text-right whitespace-nowrap">
                        <button type="button" className="text-xs underline mr-3" onClick={() => { setOpen(open === v.id ? null : v.id); setComparing(null); }}>{open === v.id ? "Close" : "Open"}</button>
                        {list?.canEdit && y.versions.length > 1 && (y.mainId !== v.id || y.mainMarked) && (
                          <button type="button" className="text-xs underline mr-3" onClick={() => void makeMain(v, y.mainId !== v.id)}>{y.mainId === v.id ? "Unmark main" : "Make main"}</button>
                        )}
                        {list?.canEdit && !v.signed && <button type="button" className="text-xs underline text-red-400" onClick={() => void del(v)}>Delete</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
          ))}
          {open && <VersionView key={open} id={open} onSaved={async newId => { await load(); setOpen(newId); }} />}
        </>
      )}
    </div>
  );
}

function ImportPanel({ imp, busy, onCancel, onSave, setChoice, setPart, setCompany, addNominal }: {
  imp: { preview: Preview; choices: Record<number, string>; parts: Record<number, number> }; busy: boolean; onCancel: () => void; onSave: () => void;
  setChoice: (row: number, v: string) => void; setPart: (row: number, v: number) => void; setCompany: (id: number) => void;
  addNominal: (n: { code: string; name: string }) => void;
}) {
  const p = imp.preview;
  const [onlyCheck, setOnlyCheck] = useState(true);
  const codeOf = (l: PLine) => imp.choices[l.row] ?? (l.skip ? "skip" : l.code ?? "");
  // "+ New Sage code…" in a line's picker opens the form under that line
  const [newFor, setNewFor] = useState<number | null>(null);
  const counts = useMemo(() => {
    let matched = 0, check = 0, need = 0;
    for (const l of p.lines) {
      const c = imp.choices[l.row];
      if (c === "skip") continue;
      if (c) matched++;
      else if (!l.code) need++;
      else if (l.suggestion.how === "guess") check++;
      else matched++;
    }
    return { matched, check, need };
  }, [p.lines, imp.choices]);
  const shown = onlyCheck ? p.lines.filter(l => !imp.choices[l.row] && (l.suggestion.how === "guess" || l.suggestion.how === "none")) : p.lines;
  const company = p.companies.find(c => c.id === p.entityId);
  const options = useMemo(() => p.nominals.map(n => <option key={n.code} value={n.code}>{n.code} {n.name}</option>), [p.nominals]);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4 space-y-3" style={card}>
        <div className="text-white font-semibold">Import {p.fileName}</div>
        <div className="flex flex-wrap gap-4 items-end text-sm">
          <label className="flex flex-col gap-1 text-xs" style={muted}>Company
            <select className={inp} style={inpStyle} value={p.entityId ?? ""} onChange={e => setCompany(Number(e.target.value))}>
              {!p.entityId && <option value="">Choose…</option>}
              {p.companies.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <div style={muted}>{yearLabel(p.yearEnd)} · {p.weeks} weeks from w/c {fmtDate(p.firstWeek)}</div>
          <div style={muted}>Saved as {p.label ?? "the next version"}{p.versions.length ? ` (this year has ${p.versions.map(v => v.label).join(", ")})` : ""}</div>
        </div>
        {p.workbookCompany && !p.entityId && <p className="text-sm" style={{ color: "#fbbf24" }}>The workbook says &ldquo;{p.workbookCompany}&rdquo;: choose which company that is.</p>}
        {p.workbookCompany && p.entityId && p.guessedEntityId && p.guessedEntityId !== p.entityId && (
          <p className="text-sm" style={{ color: "#fbbf24" }}>The workbook says &ldquo;{p.workbookCompany}&rdquo;, which looks like {p.companies.find(c => c.id === p.guessedEntityId)?.label ?? "another company"}. Check it&apos;s this company&apos;s workbook and not a copy of that one.</p>
        )}
        {p.datesMoved && (
          <p className="text-sm" style={{ color: "#fbbf24" }}>The workbook&apos;s week dates start on {fmtDate(p.datesMoved)}, which isn&apos;t this year (they look copied from another year). The Hub puts the weeks in the year to {fmtDate(p.yearEnd)}, from w/c {fmtDate(p.firstWeek)}: check the figures belong to this year.</p>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Lines found</div><div className="text-white text-lg font-semibold">{p.lines.length}</div></div>
          <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Matched</div><div className="text-white text-lg font-semibold">{counts.matched}</div></div>
          <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>A guess – check</div><div className="text-lg font-semibold" style={{ color: "#fbbf24" }}>{counts.check}</div></div>
          <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Need a code</div><div className="text-lg font-semibold" style={{ color: counts.need ? "#f87171" : "#fff" }}>{counts.need}</div></div>
        </div>
        <p className="text-xs" style={muted}>Each line is matched to a Sage code by its name. The workbook&apos;s own codes are older than Sage&apos;s (it has 4100 for Production Management; Sage has 4000), so they&apos;re only shown to help you check. Your choices are remembered for the next import. A line you don&apos;t need can be left out.</p>
        <p className="text-xs" style={muted}>
          Staff Salaries: {p.staff.count} {p.staff.count === 1 ? "role" : "roles"}{p.staff.companies.length ? ` across ${p.staff.companies.length} ${p.staff.companies.length === 1 ? "company" : "companies"}` : ""}.
          {p.staff.oldRate ? ` ${p.staff.oldRate} use the NI rate from before April 2025; NI and pension will be worked out again on today's rates.` : ""}
          {p.notes ? ` ${p.notes} show notes come in on their weeks.` : ""}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyCheck} onChange={e => setOnlyCheck(e.target.checked)} className="w-4 h-4" /> Only lines to check</label>
        <span className="text-xs" style={muted}>{shown.length} of {p.lines.length} lines shown</span>
      </div>
      <div className="rounded-lg border overflow-x-auto" style={card}>
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-left" style={muted}>
            <th scope="col" className="px-3 py-2 font-medium">Workbook line</th><th scope="col" className="px-2 py-2 font-medium">Section</th>
            <th scope="col" className="px-2 py-2 font-medium text-right">Year total</th><th scope="col" className="px-2 py-2 font-medium">Sage code</th>
            {company && company.parts.length > 1 && <th scope="col" className="px-2 py-2 font-medium">Part</th>}
            <th scope="col" className="px-3 py-2 font-medium">How it was matched</th>
          </tr></thead>
          <tbody>
            {shown.map(l => {
              const v = codeOf(l);
              const how = imp.choices[l.row] ? { text: imp.choices[l.row] === "skip" ? "Left out" : "Your choice", color: "var(--psg-muted)" } : HOW[l.suggestion.how];
              return (
                <Fragment key={l.row}>
                <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal text-white">{l.label}{l.workbookCode && <span className="ml-1 text-xs" style={muted}>({l.workbookCode} in the workbook)</span>}</th>
                  <td className="px-2 py-1.5 text-xs" style={muted}>{SECTION_LABELS[l.section]}</td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">{whole(l.total)}</td>
                  <td className="px-2 py-1.5">
                    <select aria-label={`Sage code for ${l.label}`} className={`${inp} max-w-[18rem]`} style={inpStyle} value={v} onChange={e => { if (e.target.value === "new") setNewFor(l.row); else setChoice(l.row, e.target.value); }}>
                      {!v && <option value="">Choose a Sage code…</option>}
                      <option value="skip">Leave this line out</option>
                      <option value="new">+ New Sage code…</option>
                      {options}
                    </select>
                  </td>
                  {company && company.parts.length > 1 && (
                    <td className="px-2 py-1.5">
                      <select aria-label={`Part of the company for ${l.label}`} className={inp} style={inpStyle} value={imp.parts[l.row] ?? l.part ?? company.id} onChange={e => setPart(l.row, Number(e.target.value))}>
                        {company.parts.map(pt => <option key={pt.id} value={pt.id}>{pt.name}</option>)}
                      </select>
                    </td>
                  )}
                  <td className="px-3 py-1.5 text-xs" style={{ color: how.color }}>{how.text}</td>
                </tr>
                {newFor === l.row && (
                  <tr><td colSpan={6} className="px-3 pb-2">
                    <NewSageCode startOpen entityId={p.entityId} fits={c => codeFits(l.section, c)} range={SECTION_RANGE[l.section] ?? "any code"}
                      initialCode={l.workbookCode && /^\d{4,8}$/.test(l.workbookCode) && !p.nominals.some(n => n.code === l.workbookCode) ? l.workbookCode : ""} initialName={l.label}
                      onCancel={() => setNewFor(null)} onAdded={n => { addNominal(n); setChoice(l.row, n.code); setNewFor(null); }} />
                  </td></tr>
                )}
                </Fragment>
              );
            })}
            {!shown.length && <tr><td colSpan={6} className="px-3 py-4 text-sm" style={muted}>Nothing left to check. Untick &ldquo;Only lines to check&rdquo; to see every line.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" disabled={busy || !p.entityId || counts.need > 0} onClick={onSave} className={`${btn} text-white disabled:opacity-50`} style={{ backgroundColor: "var(--psg-blue)" }}>
          {busy ? "Importing…" : `Import as ${p.label ?? "a new version"}`}
        </button>
        <button type="button" onClick={onCancel} className={`${btn} border`} style={{ borderColor: "var(--psg-card-border)", ...muted }}>Cancel</button>
        {counts.need > 0 && <span className="text-xs" style={{ color: "#f87171" }}>Give every line a Sage code, or leave it out, first.</span>}
      </div>
    </div>
  );
}
