"use client";
// Finance › Projections (12 Dec 2026, stage 1): each company's projections by financial year, moved in
// from the projection workbooks. Import a workbook, check the Sage code each line is matched to (by its
// name; the workbook's own codes are older than Sage's), then it's saved as a new version. A version
// shows its lines by Sage code and part of the company, and the staff plan (pay only with See salaries).
// The weekly grid, P&L, balance sheet and purchase tests come in later stages (docs/PROJECTIONS_PLAN.md).
import { useCallback, useEffect, useMemo, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate, fmtMoney } from "@/lib/format";
import { SECTIONS, SECTION_LABELS, type Section } from "@/lib/projectionsCore";

type Company = { id: number; name: string; label: string; parts: { id: number; name: string }[] };
type VersionRow = { id: number; number: number; label: string; source: string | null; createdAt: string; by: string | null; lines: number; staff: number };
type List = { companies: Company[]; canEdit: boolean; seeSalaries: boolean; projections: { id: number; entityId: number; yearEnd: string; versions: VersionRow[] }[] };
type Sugg = { code: string | null; how: "remembered" | "name" | "guess" | "none" };
type PLine = { row: number; section: Section; dir: string; label: string; workbookCode: string | null; total: number; suggestion: Sugg; code: string | null; skip: boolean; part: number | null };
type Preview = {
  fileName: string; workbookCompany: string | null; entityId: number | null; companies: Company[]; parts: { id: number; name: string }[];
  yearEnd: string; firstWeek: string; weeks: number; label: string | null; versions: { number: number; label: string }[];
  lines: PLine[]; notes: number; staff: { count: number; oldRate: number; companies: string[] }; nominals: { code: string; name: string }[];
};
type Version = {
  id: number; label: string; source: string | null; createdAt: string; by: string | null; company: string; yearEnd: string; weeks: string[];
  lines: { id: number; section: Section; nominalCode: string; nominalName: string | null; name: string; part: { id: number; name: string } | null; vat: boolean; total: number }[];
  staff: { id: number; role: string; name: string | null; company: string | null; director: boolean; months: boolean[]; salary: number | null }[];
  seeSalaries: boolean; canEdit: boolean; notes: unknown[];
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
  const [company, setCompany] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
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

  const del = async (v: VersionRow) => {
    if (!(await confirmDialog(`Delete version ${v.label}? This can't be undone.`, { danger: true, confirmLabel: "Delete" }))) return;
    const r = await fetch(`/api/finance/projections/versions/${v.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { setErr("Couldn't delete it."); return; }
    if (open === v.id) setOpen(null);
    await load();
  };

  const years = list?.projections.filter(p => p.entityId === company) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Company">
          {(list?.companies ?? []).map(c => (
            <button key={c.id} type="button" onClick={() => { setCompany(c.id); setOpen(null); }} aria-pressed={company === c.id} className="px-3 py-1 rounded text-xs"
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

      {imp ? (
        <ImportPanel imp={imp} busy={busy} onCancel={() => setImp(null)} onSave={save}
          setChoice={(row, v) => setImp(s => s && { ...s, choices: { ...s.choices, [row]: v } })}
          setPart={(row, v) => setImp(s => s && { ...s, parts: { ...s.parts, [row]: v } })}
          setCompany={id => void preview(imp.file, imp.preview.fileName, id, imp.choices, {})} />
      ) : (
        <>
          {list && !years.length && (
            <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>
              No projections for this company yet.{list.canEdit ? " Import its projections workbook to start." : ""}
            </p>
          )}
          {years.map(y => (
            <div key={y.id} className="rounded-lg border" style={card}>
              <div className="px-4 py-2 text-sm font-semibold text-white">{yearLabel(y.yearEnd)}</div>
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="text-xs text-left" style={muted}>
                  <th scope="col" className="px-4 py-1.5 font-medium">Version</th><th scope="col" className="px-2 py-1.5 font-medium">From</th>
                  <th scope="col" className="px-2 py-1.5 font-medium">Saved</th><th scope="col" className="px-2 py-1.5 font-medium text-right">Lines</th>
                  <th scope="col" className="px-2 py-1.5 font-medium text-right">Staff rows</th><th scope="col" className="px-4 py-1.5"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody>
                  {y.versions.map((v, i) => (
                    <tr key={v.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <th scope="row" className="px-4 py-1.5 text-left font-medium text-white">{v.label}{i === 0 && <span className="ml-2 text-xs font-normal" style={muted}>latest</span>}</th>
                      <td className="px-2 py-1.5" style={muted}><div className="truncate max-w-[16rem]" title={v.source ?? undefined}>{v.source ?? "Made in the Hub"}</div></td>
                      <td className="px-2 py-1.5" style={muted}><div className="whitespace-nowrap">{fmtDate(v.createdAt)}</div>{v.by && <div className="text-xs truncate max-w-[10rem]">{v.by}</div>}</td>
                      <td className="px-2 py-1.5 text-right">{v.lines}</td><td className="px-2 py-1.5 text-right">{v.staff}</td>
                      <td className="px-4 py-1.5 text-right whitespace-nowrap">
                        <button type="button" className="text-xs underline mr-3" onClick={() => setOpen(open === v.id ? null : v.id)}>{open === v.id ? "Close" : "Open"}</button>
                        {list?.canEdit && <button type="button" className="text-xs underline text-red-400" onClick={() => void del(v)}>Delete</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
          ))}
          {open && <VersionView id={open} />}
        </>
      )}
    </div>
  );
}

function ImportPanel({ imp, busy, onCancel, onSave, setChoice, setPart, setCompany }: {
  imp: { preview: Preview; choices: Record<number, string>; parts: Record<number, number> }; busy: boolean; onCancel: () => void; onSave: () => void;
  setChoice: (row: number, v: string) => void; setPart: (row: number, v: number) => void; setCompany: (id: number) => void;
}) {
  const p = imp.preview;
  const [onlyCheck, setOnlyCheck] = useState(true);
  const codeOf = (l: PLine) => imp.choices[l.row] ?? (l.skip ? "skip" : l.code ?? "");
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
                <tr key={l.row} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal text-white">{l.label}{l.workbookCode && <span className="ml-1 text-xs" style={muted}>({l.workbookCode} in the workbook)</span>}</th>
                  <td className="px-2 py-1.5 text-xs" style={muted}>{SECTION_LABELS[l.section]}</td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">{whole(l.total)}</td>
                  <td className="px-2 py-1.5">
                    <select aria-label={`Sage code for ${l.label}`} className={`${inp} max-w-[18rem]`} style={inpStyle} value={v} onChange={e => setChoice(l.row, e.target.value)}>
                      {!v && <option value="">Choose a Sage code…</option>}
                      <option value="skip">Leave this line out</option>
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

function VersionView({ id }: { id: number }) {
  const [v, setV] = useState<Version | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    void fetch(`/api/finance/projections/versions/${id}`).then(async r => {
      if (!live) return;
      if (!r.ok) { setErr("Couldn't open that version."); return; }
      setV(await r.json());
    }).catch(() => live && setErr("Couldn't open that version."));
    return () => { live = false; };
  }, [id]);
  if (err) return <p className="text-sm text-red-400">{err}</p>;
  if (!v) return <p className="text-sm" style={muted}>Opening…</p>;
  const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
  const paidText = (m: boolean[]) => { const n = m.filter(Boolean).length; if (!n) return "Not this year"; if (n === 12) return "All year"; const f = m.indexOf(true), l = m.lastIndexOf(true); return n === l - f + 1 ? `${MONTHS[f]}–${MONTHS[l]}` : `${n} months`; };
  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4" style={card}>
        <div className="text-white font-semibold">{v.company} · {yearLabel(v.yearEnd)} · {v.label}</div>
        <div className="text-xs mt-1" style={muted}>{v.weeks.length} weeks from w/c {fmtDate(v.weeks[0])}{v.source ? ` · from ${v.source}` : ""} · saved {fmtDate(v.createdAt)}{v.by ? ` by ${v.by}` : ""}. Year totals include VAT, as the workbook has them. The weekly grid, P&amp;L and balance sheet come next.</div>
      </div>
      {SECTIONS.map(s => {
        const ls = v.lines.filter(l => l.section === s);
        if (!ls.length) return null;
        return (
          <div key={s} className="rounded-lg border overflow-x-auto" style={card}>
            <table className="w-full text-sm">
              <caption className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide" style={muted}>{SECTION_LABELS[s]}</caption>
              <thead><tr className="text-xs text-left" style={muted}>
                <th scope="col" className="px-4 py-1.5 font-medium w-24">Sage code</th><th scope="col" className="px-2 py-1.5 font-medium">Line</th>
                <th scope="col" className="px-2 py-1.5 font-medium">Part</th><th scope="col" className="px-2 py-1.5 font-medium">VAT</th>
                <th scope="col" className="px-4 py-1.5 font-medium text-right">Year total</th>
              </tr></thead>
              <tbody>
                {ls.map(l => (
                  <tr key={l.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-4 py-1.5" title={l.nominalName ?? undefined}>{l.nominalCode}</td>
                    <th scope="row" className="px-2 py-1.5 text-left font-normal text-white">{l.name}{l.nominalName && <span className="ml-1 text-xs" style={muted}>· {l.nominalName}</span>}</th>
                    <td className="px-2 py-1.5" style={muted}>{l.part?.name ?? "–"}</td>
                    <td className="px-2 py-1.5" style={muted}>{l.vat ? "Includes VAT" : "No VAT"}</td>
                    <td className="px-4 py-1.5 text-right">{whole(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      {v.staff.length > 0 && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <caption className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide" style={muted}>Staff plan</caption>
            <thead><tr className="text-xs text-left" style={muted}>
              <th scope="col" className="px-4 py-1.5 font-medium">Role</th><th scope="col" className="px-2 py-1.5 font-medium">Name</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Company</th><th scope="col" className="px-2 py-1.5 font-medium">Paid</th>
              <th scope="col" className="px-4 py-1.5 font-medium text-right">Salary</th>
            </tr></thead>
            <tbody>
              {v.staff.map(s => (
                <tr key={s.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <th scope="row" className="px-4 py-1.5 text-left font-normal text-white">{s.role}{s.director && <span className="ml-1 text-xs" style={muted}>· director</span>}</th>
                  <td className="px-2 py-1.5" style={muted}>{s.name ?? "–"}</td>
                  <td className="px-2 py-1.5" style={muted}>{s.company ?? "–"}</td>
                  <td className="px-2 py-1.5" style={muted}>{paidText(s.months)}</td>
                  <td className="px-4 py-1.5 text-right">{s.salary == null ? <span style={muted} aria-label="Hidden">•••••</span> : whole(s.salary)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!v.seeSalaries && <p className="px-4 py-2 text-xs" style={muted}>Pay is hidden: it needs the See salaries tick (Admin › Users).</p>}
        </div>
      )}
    </div>
  );
}
