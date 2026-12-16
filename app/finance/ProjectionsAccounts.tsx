"use client";
// Finance › Projections stage 3 (13 Dec 2026): a version's monthly P&L (by Sage code, whole company or one
// part of it) and its balance sheet (last year end → this year end), both worked out from the weekly cash.
// Last year end's figures are typed in or loaded from a Sage trial balance; year-end stock, debtors and
// creditors can be typed; depreciation, the Annual Investment Allowance and associated companies are set here.
import { useEffect, useState } from "react";
import { fmtMoney } from "@/lib/format";
import { ASSETS, GROUP_LABELS, LIABILITIES, MONTH_NAMES, TYPED_GROUPS, type Group } from "@/lib/projectionsPL";
import { FollowOn, type Follow } from "./ProjectionsFollow";
import { useGridHover } from "./useGridHover";
import { promptDialog } from "@/components/Dialogs";

type PLRow = { code: string; months: number[]; total: number; lines: number[] };
type PLSection = { key: "sales" | "cos" | "overheads"; rows: PLRow[]; months: number[]; total: number };
export type PL = {
  sections: PLSection[]; gross: number[]; grossTotal: number; net: number[]; netTotal: number;
  extras: { code: string; label: string; section: PLSection["key"]; months: number[]; total: number }[];
  ct: { taxable: number; tax: number; associated: number; lossIn: number; lossUsed: number; lossOut: number } | null; afterTax: number | null;
};
export type BS = {
  rows: { group: Group; start: number; end: number; typed?: boolean }[]; cash: { start: number; end: number };
  assets: { start: number; end: number }; liabilities: { start: number; end: number }; net: { start: number; end: number };
  equity: { start: number; end: number }; check: number; profitAfterTax: number;
};
export type PLSettings = {
  start: Partial<Record<Group, number>>; startSource: string | null; associated: number; associatedDefault: number; associatedTyped: boolean;
  yearEndTyped: { stock: number | null; debtors: number | null; creditors: number | null }; depYears: number; depOpening: number; aia: boolean;
  debtorDays?: number | null; creditorDays?: number | null;
  ctAuto?: boolean; lossesBrought?: number;
};
type V = {
  id: number; canEdit: boolean; parts: { id: number; name: string }[]; lines: { id: number; name: string; note?: string | null }[];
  plNotes?: { rows: Record<string, string>; months: Record<string, string> };
  pl: { all: PL; parts: Record<string, PL> }; bs: BS; plSettings: PLSettings; nominalNames: Record<string, string>;
  settings: { openingBalance: number; openingVat: number; startsFrom?: string | null };
  follow?: Follow;
  yearWeeks: { count: number; left: number; lastWeek: string | null };
  earned?: { pl: PL; sales: EarnedSide; costs: EarnedSide } | null;
  loans?: { lineId: number; rate: number; owedStart: number; interest: number; capital: number; owedEnd: number; unpaid: number; carried?: boolean }[];
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium";
const red = "#f87171";
const cell = (n: number | null) => (n == null || !Math.round(n) ? "" : Math.round(n).toLocaleString("en-GB"));
const whole = (n: number) => fmtMoney(n, { whole: true });
const LABEL = { sales: "Sales", cos: "Cost of sales", overheads: "Overheads" } as const;
type EarnedSide = { days: number; weeks: number; paid: number; earlier: number; later: number; earned: number };
const readFile = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

async function patch(id: number, body: unknown): Promise<string | null> {
  const r = await fetch(`/api/finance/projections/versions/${id}`, { method: "PATCH", body: JSON.stringify(body) }).catch(() => null);
  if (r?.ok) return null;
  return (await r?.json().catch(() => null))?.error ?? "That didn't save. Try again.";
}

function Num({ label, value, disabled, onSave, placeholder, width = "w-32" }: { label: string; value: number | null; disabled: boolean; onSave: (n: number | null) => void; placeholder?: string; width?: string }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the saved figure after a reload
  useEffect(() => { setText(value == null ? "" : String(value)); }, [value]);
  const commit = () => {
    const t = text.replace(/[£,\s]/g, "");
    const n = t === "" ? null : Number(t);
    if (n !== null && !Number.isFinite(n)) return;
    if (n !== value) onSave(n);
  };
  return (
    <label className="flex flex-col gap-1 text-xs" style={muted}>{label}
      <input className={`${inp} ${width} text-right`} style={inpStyle} inputMode="decimal" disabled={disabled} value={text} placeholder={placeholder}
        onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </label>
  );
}

export function PLView({ v, onChanged }: { v: V; onChanged?: () => Promise<void> }) {
  const [part, setPart] = useState<"all" | number>("all");
  // counted when paid (the cash) or when earned (14 Dec 2026): earned is for the whole company
  const [basis, setBasis] = useState<"paid" | "earned">("paid");
  const [err, setErr] = useState("");
  const earnedOn = basis === "earned" && part === "all";
  const pl = earnedOn && v.earned ? v.earned.pl : part === "all" ? v.pl.all : v.pl.parts[String(part)] ?? v.pl.all;
  const saveDays = async (body: Record<string, number | null>) => {
    const e = await patch(v.id, { debtorDays: v.plSettings.debtorDays ?? null, creditorDays: v.plSettings.creditorDays ?? null, ...body });
    setErr(e ?? ""); if (!e) await onChanged?.();
  };
  const side = (t: EarnedSide, what: "Sales" | "Costs") => (
    <tr className="border-t" style={border}>
      <th scope="row" className="px-3 py-1 text-left font-normal text-white">{what}</th>
      <td className="px-3 py-1 text-right">{whole(t.paid)}</td>
      <td className="px-3 py-1 text-right">{t.earlier ? `(${whole(t.earlier)})` : "–"}</td>
      <td className="px-3 py-1 text-right">{t.later ? whole(t.later) : "–"}</td>
      <td className="px-3 py-1 text-right font-semibold text-white">{whole(t.earned)}</td>
    </tr>
  );
  const nameBg = { backgroundColor: "var(--psg-card-bg)" };
  // a projection that starts part-way through the year (16 Dec 2026) only shows its months from the start
  const fromMonth = v.settings.startsFrom ? (Number(v.settings.startsFrom.slice(5, 7)) + 8) % 12 : 0;
  // notes on the P&L (16 Dec 2026): one per row (Sage code) and one per month
  const notes = v.plNotes ?? { rows: {}, months: {} };
  const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}…` : t);
  const editNote = async (what: { row: string } | { month: number }, label: string, now: string | undefined) => {
    const text = await promptDialog(`Note for ${label}${now ? ` (now: "${now}")` : ""}. Leave it empty to remove the note.`, { confirmLabel: "Save", optional: true, placeholder: "e.g. PM fees: Jack and the Beanstalk and Curious Incident" });
    if (text === null) return;
    const e = await patch(v.id, { plNote: { ...what, text } });
    setErr(e ?? ""); if (!e) await onChanged?.();
  };
  const noteChip = (noteKey: string, label: string) => {
    const t = notes.rows[noteKey];
    if (!t && !v.canEdit) return null;
    const chip = t ? <span className="ml-2 rounded px-1 font-normal" style={{ backgroundColor: "rgba(251,191,36,0.15)", color: "#fbbf24" }}>{short(t, 40)}</span> : <span className="ml-2 font-normal opacity-40">+ note</span>;
    return v.canEdit ? <button type="button" onClick={() => void editNote({ row: noteKey }, label, t)} className="hover:underline" title={t ?? "Add a note"} aria-label={t ? `Note for ${label}: ${t}` : `Add a note for ${label}`}>{chip}</button> : <span title={t}>{chip}</span>;
  };
  const row = (label: React.ReactNode, months: (number | null)[], total: number | null, o: { strong?: boolean; sign?: boolean; key?: string; title?: string; note?: { key: string; label: string } } = {}) => (
    <tr key={o.key} className="border-t" style={border}>
      <th scope="row" className={`sticky left-0 px-3 py-1 text-left whitespace-nowrap ${o.strong ? "font-semibold text-white" : "font-normal"}`} style={nameBg} title={o.title}>{label}{o.note && noteChip(o.note.key, o.note.label)}</th>
      {months.map((n, i) => i < fromMonth ? null : <td key={i} className={`px-2 py-1 text-right tabular-nums ${o.strong ? "font-semibold" : ""}`} style={{ color: o.sign && n != null && n < 0 ? red : o.strong ? "#fff" : undefined }}>{cell(n)}</td>)}
      <td className={`px-3 py-1 text-right tabular-nums ${o.strong ? "font-semibold" : ""}`} style={{ color: o.sign && total != null && total < 0 ? red : "#fff" }}>{total == null ? "" : cell(total) || "–"}</td>
    </tr>
  );
  // hover a row: the cash lines in it, with their notes
  const lineNames = (r: PLRow) => r.lines.map(id => v.lines.find(l => l.id === id)).filter(Boolean).map(l => (l!.note ? `${l!.name}: ${l!.note}` : l!.name)).join("\n");
  const gridRef = useGridHover();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs max-w-3xl" style={muted}>Worked out from the weekly cash, counted when paid and without VAT. Lines on Sage codes 4000 and above are in the P&amp;L (purchases, loans and VAT aren&apos;t). A week counts in the month its Friday falls in (payday is the month&apos;s last Friday).{v.yearWeeks.left ? ` The last ${v.yearWeeks.left === 1 ? "week is" : `${v.yearWeeks.left} weeks are`} next year's (after 31 March), so ${v.yearWeeks.left === 1 ? "it isn't" : "they aren't"} counted here.` : ""}</p>
        <div className="flex gap-1" role="group" aria-label="How the P&L is counted">
          {([["paid", "Counted when paid"], ["earned", "Counted when earned"]] as const).map(([k, t]) => (
            <button key={k} type="button" onClick={() => { setBasis(k); if (k === "earned") setPart("all"); }} aria-pressed={basis === k} className="px-3 py-1 rounded text-xs"
              style={{ backgroundColor: basis === k ? "rgba(91,141,239,0.2)" : "transparent", color: basis === k ? "#fff" : "var(--psg-muted)" }}>{t}</button>
          ))}
        </div>
        {v.parts.length > 1 && basis === "paid" && (
          <div className="flex gap-1" role="group" aria-label="Part of the company">
            {[{ id: "all" as const, name: "Whole company" }, ...v.parts].map(p => (
              <button key={p.id} type="button" onClick={() => setPart(p.id)} aria-pressed={part === p.id} className="px-3 py-1 rounded text-xs"
                style={{ backgroundColor: part === p.id ? "rgba(91,141,239,0.2)" : "transparent", color: part === p.id ? "#fff" : "var(--psg-muted)" }}>{p.name}</button>
            ))}
          </div>
        )}
      </div>
      {basis === "earned" && (
        <div className="rounded-lg border p-3 space-y-2" style={card}>
          <p className="text-xs max-w-3xl" style={muted}>Counted when the work is done rather than when the money moves. Clients pay us some days after the work, and we pay suppliers some days after theirs, so sales and costs move earlier by that many days (to the nearest week). Wages and NI, bank charges and interest, and tax are paid when due, so they stay put. The last weeks&apos; work is paid after the year end, so it&apos;s taken as what was paid in those weeks.</p>
          <div className="flex flex-wrap gap-3 items-end">
            <Num label="Days clients take to pay us" value={v.plSettings.debtorDays ?? null} disabled={!v.canEdit} placeholder="e.g. 30" width="w-24" onSave={n => void saveDays({ debtorDays: n == null ? null : Math.round(n) })} />
            <Num label="Days we take to pay suppliers" value={v.plSettings.creditorDays ?? null} disabled={!v.canEdit} placeholder="e.g. 30" width="w-24" onSave={n => void saveDays({ creditorDays: n == null ? null : Math.round(n) })} />
          </div>
          {err && <p role="alert" className="text-xs" style={{ color: red }}>{err}</p>}
          {!v.earned && <p className="text-sm text-white">Put in the days to see the P&amp;L counted when earned.</p>}
          {v.earned && (
            <table className="text-sm w-full max-w-3xl">
              <caption className="text-left text-xs pb-1" style={muted}>From paid to earned (without VAT)</caption>
              <thead><tr className="text-xs" style={muted}>
                <th scope="col" className="px-3 py-1 text-left font-medium"></th><th scope="col" className="px-3 py-1 text-right font-medium">Paid this year</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Less: paid for last year&apos;s work</th><th scope="col" className="px-3 py-1 text-right font-medium">Add: this year&apos;s work paid next year</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Earned</th>
              </tr></thead>
              <tbody>{side(v.earned.sales, "Sales")}{side(v.earned.costs, "Costs")}</tbody>
            </table>
          )}
          {v.earned && v.plSettings.start.debtors != null && v.earned.sales.weeks > 0 && (
            <p className="text-xs" style={muted}>Check: money owed to us at the start on the balance sheet is {whole(v.plSettings.start.debtors ?? 0)} with VAT; the first {v.earned.sales.weeks} week{v.earned.sales.weeks === 1 ? "" : "s"} brought in {whole(v.earned.sales.earlier)} without VAT. If they&apos;re far apart, the days may need changing.</p>
          )}
        </div>
      )}
      {(basis === "paid" || v.earned) && <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Sales</div><div className="text-white text-lg font-semibold">{whole(pl.sections[0].total)}</div></div>
        <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Gross profit</div><div className="text-lg font-semibold" style={{ color: pl.grossTotal < 0 ? red : "#fff" }}>{whole(pl.grossTotal)}</div><div className="text-xs" style={muted}>{pl.sections[0].total ? `${Math.round((pl.grossTotal / pl.sections[0].total) * 100)}% of sales` : ""}</div></div>
        <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>Net profit before tax</div><div className="text-lg font-semibold" style={{ color: pl.netTotal < 0 ? red : "#fff" }}>{whole(pl.netTotal)}</div></div>
        <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>{pl.ct ? "Profit after tax" : "Tax"}</div><div className="text-lg font-semibold" style={{ color: (pl.afterTax ?? 0) < 0 ? red : "#fff" }}>{pl.afterTax == null ? "–" : whole(pl.afterTax)}</div>{!pl.ct && <div className="text-xs" style={muted}>worked out for the whole company</div>}</div>
      </div>
      <div className="rounded-lg border overflow-auto" style={card}>
        <table ref={gridRef} className="proj-grid text-xs border-separate border-spacing-0 w-full">
          <thead><tr style={muted}>
            <th scope="col" className="sticky left-0 px-3 py-1.5 text-left font-medium min-w-[16rem]" style={nameBg}>Sage code</th>
            {MONTH_NAMES.map((m, i) => i < fromMonth ? null : <th key={m} scope="col" className="px-2 py-1.5 text-right font-medium">{m}</th>)}
            <th scope="col" className="px-3 py-1.5 text-right font-medium">Year</th>
          </tr>
          {(v.canEdit || Object.keys(notes.months).length > 0) && (
            <tr style={muted}>
              <td className="sticky left-0 px-3 pb-1 text-[11px]" style={nameBg}>Month notes{v.canEdit ? " (click to add or change)" : ""}</td>
              {MONTH_NAMES.map((m, i) => {
                if (i < fromMonth) return null;
                const t = notes.months[String(i)];
                const body = t ? <span style={{ color: "#fbbf24" }}>{short(t, 30)}</span> : <span className="opacity-40">+ note</span>;
                return (
                  <td key={m} className="px-1 pb-1 align-top text-[10px] leading-tight text-right" title={t}>
                    {v.canEdit ? <button type="button" onClick={() => void editNote({ month: i }, m, t)} className="block w-full text-right whitespace-normal break-words hover:underline" aria-label={t ? `Note for ${m}: ${t}` : `Add a note for ${m}`}>{body}</button> : t ? <span className="block whitespace-normal break-words">{body}</span> : null}
                  </td>
                );
              })}
              <td />
            </tr>
          )}
          </thead>
          <tbody>
            {pl.sections.map(s => [
              <tr key={`${s.key}-h`}><th scope="rowgroup" colSpan={14 - fromMonth} className="px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide" style={muted}>{LABEL[s.key]}</th></tr>,
              ...s.rows.map(r => row(<><span style={muted}>{r.code}</span> <span className="text-white">{v.nominalNames[r.code] ?? ""}</span></>, r.months, r.total, { key: r.code, title: lineNames(r), note: { key: r.code, label: `${r.code} ${v.nominalNames[r.code] ?? ""}`.trim() } })),
              ...pl.extras.filter(e => e.section === s.key).map(e => row(<><span style={muted}>{e.code}</span> <span className="text-white italic">{e.label}</span></>, e.months, e.total, { key: `x-${e.label}` })),
              !s.rows.length && !pl.extras.some(e => e.section === s.key) ? <tr key={`${s.key}-none`}><td colSpan={14 - fromMonth} className="px-3 py-1" style={muted}>None</td></tr> : null,
              row(`Total ${LABEL[s.key].toLowerCase()}`, s.months, s.total, { strong: true, key: `${s.key}-t` }),
              s.key === "cos" ? row("Gross profit", pl.gross, pl.grossTotal, { strong: true, sign: true, key: "gross" }) : null,
            ])}
            <tr><td colSpan={14 - fromMonth} className="pt-2" /></tr>
            {row("Net profit before tax", pl.net, pl.netTotal, { strong: true, sign: true, key: "net" })}
            {pl.ct && row(<>Corporation tax <span style={muted}>(estimate)</span></>, Array(12).fill(null), pl.ct.tax, { key: "ct" })}
            {pl.ct && row("Profit after tax", Array(12).fill(null), pl.afterTax, { strong: true, sign: true, key: "after" })}
          </tbody>
        </table>
      </div>
      {pl.ct && (
        <p className="text-xs" style={muted}>
          Corporation tax is an estimate: on taxable profit of {whole(pl.ct.taxable)} (the profit, with depreciation added back{v.plSettings.aia ? " and purchases taken off in full under the Annual Investment Allowance" : ""}), at 19% to 25% with marginal relief,
          the limits shared with {pl.ct.associated} associated {pl.ct.associated === 1 ? "company" : "companies"}.
          {pl.ct.lossIn > 0 ? ` Losses brought forward: ${whole(pl.ct.lossIn)}, of which ${whole(pl.ct.lossUsed)} comes off this year's profit.` : ""}
          {pl.ct.lossOut > 0 ? ` Losses carried to next year: ${whole(pl.ct.lossOut)}.` : ""} Check it with the accountant. Change these on the Balance sheet tab.
        </p>
      )}
      </>}
      {part !== "all" && <p className="text-xs" style={muted}>A part of the company shows its own lines (and depreciation on its own purchases). Tax and changes in stock, debtors and creditors are only worked out for the whole company.</p>}
    </div>
  );
}

export function BSView({ v, onChanged }: { v: V; onChanged: () => Promise<void> }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [setCash, setSetCash] = useState(true);
  const [note, setNote] = useState("");
  const s = v.plSettings, bs = v.bs, edit = v.canEdit;
  const save = async (body: unknown) => { const e = await patch(v.id, body); setErr(e ?? ""); if (!e) await onChanged(); };
  const row = (g: Group) => {
    const r = bs.rows.find(x => x.group === g)!;
    return (
      <tr key={g} className="border-t" style={border}>
        <th scope="row" className="px-3 py-1.5 text-left font-normal text-white">{GROUP_LABELS[g]}{r.typed && <span className="ml-1 text-xs" style={muted}>(typed)</span>}</th>
        <td className="px-3 py-1.5 text-right tabular-nums">{cell(r.start) || "–"}</td>
        <td className="px-3 py-1.5 text-right tabular-nums text-white">{cell(r.end) || "–"}</td>
      </tr>
    );
  };
  const total = (label: string, x: { start: number; end: number }, strong = true) => (
    <tr className="border-t" style={border}>
      <th scope="row" className={`px-3 py-1.5 text-left ${strong ? "font-semibold text-white" : "font-normal"}`}>{label}</th>
      <td className={`px-3 py-1.5 text-right tabular-nums ${strong ? "font-semibold" : ""}`} style={{ color: x.start < 0 ? red : undefined }}>{cell(x.start) || "–"}</td>
      <td className={`px-3 py-1.5 text-right tabular-nums ${strong ? "font-semibold" : ""}`} style={{ color: x.end < 0 ? red : "#fff" }}>{cell(x.end) || "–"}</td>
    </tr>
  );
  const loadTB = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr(""); setNote("");
    const r = await fetch(`/api/finance/projections/versions/${v.id}/trial-balance`, { method: "POST", body: JSON.stringify({ file: await readFile(f), fileName: f.name, setCash }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr(d?.error ?? "Couldn't read that trial balance."); return; }
    setNote(`Read ${d.codes} nominal codes. Bank ${whole(d.bank)}, VAT owed ${whole(d.vat)}${setCash ? " (put in as this version's cash and VAT at the start)" : ""}.`);
    await onChanged();
  };

  return (
    <div className="space-y-4">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-4 items-start">
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-xs" style={muted}>
              <th scope="col" className="px-3 py-2 text-left font-medium">Balance sheet</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Start of the year</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Year end{v.yearWeeks.lastWeek ? <span className="block font-normal">after w/c {new Date(`${v.yearWeeks.lastWeek}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</span> : null}</th>
            </tr></thead>
            <tbody>
              <tr><th scope="rowgroup" colSpan={3} className="px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide" style={muted}>What the company has</th></tr>
              {ASSETS.map(row)}
              {total("Cash at the bank", bs.cash, false)}
              {total("Total assets", bs.assets)}
              <tr><th scope="rowgroup" colSpan={3} className="px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide" style={muted}>What it owes</th></tr>
              {LIABILITIES.map(row)}
              {total("Total owed", bs.liabilities)}
              {total("Net assets", bs.net)}
              <tr><th scope="rowgroup" colSpan={3} className="px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide" style={muted}>Paid for by</th></tr>
              {row("capital")}{row("reserves")}
              {total("Total equity", bs.equity)}
            </tbody>
          </table>
          {!!v.loans?.length && (
            <table className="w-full text-sm border-t" style={{ borderColor: "var(--psg-border, rgba(255,255,255,0.1))" }}>
              <caption className="text-left px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide" style={muted}>Loans with a rate: repayments split this year</caption>
              <thead><tr className="text-xs" style={muted}>
                <th scope="col" className="px-3 py-1 text-left font-medium">Loan</th><th scope="col" className="px-3 py-1 text-right font-medium">Rate</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Owed at the start</th><th scope="col" className="px-3 py-1 text-right font-medium">Interest (P&amp;L)</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Paid off</th><th scope="col" className="px-3 py-1 text-right font-medium">Owed at the year end</th>
              </tr></thead>
              <tbody>
                {v.loans.map(l => (
                  <tr key={l.lineId}>
                    <th scope="row" className="px-3 py-1 text-left font-normal text-white">{v.lines.find(x => x.id === l.lineId)?.name ?? "Loan"}
                      {l.carried && <span className="block text-xs" style={muted}>carried on from last year end</span>}
                      {l.unpaid > 0.5 && <span className="block text-xs" style={{ color: red }}>{fmtMoney(l.unpaid)} of interest wasn&apos;t covered by the repayments, so it&apos;s added to the loan</span>}</th>
                    <td className="px-3 py-1 text-right">{l.rate}%</td><td className="px-3 py-1 text-right">{fmtMoney(l.owedStart)}</td>
                    <td className="px-3 py-1 text-right">{fmtMoney(l.interest)}</td><td className="px-3 py-1 text-right">{fmtMoney(l.capital)}</td><td className="px-3 py-1 text-right">{fmtMoney(l.owedEnd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="px-3 py-2 text-xs" style={{ color: Math.abs(bs.check) < 1 ? "#4ade80" : red }}>
            {Math.abs(bs.check) < 1 ? "It balances: net assets equal the equity." : `Out by ${fmtMoney(bs.check)}: tell the Hub team.`}
          </p>
          <p className="px-3 pb-3 text-xs" style={muted}>
            Reserves at the start are what&apos;s left once everything else is in, so the start always balances. Through the year: purchases on fixed-asset codes add to fixed assets (less depreciation),
            loans and repayments move the loans, VAT owed follows the VAT, corporation tax adds this year&apos;s estimate (paid next year), and the profit after tax adds to reserves. Stock, debtors and creditors carry on from the start unless you type the year-end figure.
          </p>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border p-4 space-y-3" style={card}>
            <div className="text-white font-semibold text-sm">Last year end&apos;s figures</div>
            <FollowOn id={v.id} canEdit={edit} follow={v.follow} onChanged={onChanged} />
            {!v.follow?.on && <p className="text-xs" style={muted}>{s.startSource ? `From: ${s.startSource}. ` : "Not put in yet. "}Shared by every version of this year. Cash and VAT owed at the start come from the version (Weekly cash tab).</p>}
            {edit && !v.follow?.on && (
              <div className="space-y-2">
                <label className={`${btn} inline-block cursor-pointer text-white`} style={{ backgroundColor: "var(--psg-blue)" }}>
                  {busy ? "Reading…" : "Load a Sage trial balance"}
                  <input type="file" accept=".csv,.xlsx,text/csv" className="sr-only" disabled={busy} onChange={e => { void loadTB(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={setCash} onChange={e => setSetCash(e.target.checked)} /> Also use its bank and VAT figures as this version&apos;s cash and VAT at the start</label>
                {note && <p className="text-xs" style={{ color: "#4ade80" }}>{note}</p>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {TYPED_GROUPS.map(g => (
                <Num key={g} label={GROUP_LABELS[g]} value={s.start[g] ?? 0} disabled={!edit || !!v.follow?.on} width="w-full"
                  onSave={n => void save({ startBalances: { ...s.start, [g]: n ?? 0 } })} />
              ))}
            </div>
          </div>

          <div className="rounded-lg border p-4 space-y-3" style={card}>
            <div className="text-white font-semibold text-sm">This year end</div>
            <p className="text-xs" style={muted}>Leave blank to carry the start figure on. A typed figure&apos;s change goes into the P&amp;L (more stock means lower costs; more owed to us, more income; more we owe, more costs).</p>
            <div className="grid grid-cols-2 gap-2">
              {(["stock", "debtors", "creditors"] as const).map(k => (
                <Num key={k} label={GROUP_LABELS[k]} value={s.yearEndTyped[k]} disabled={!edit} width="w-full" placeholder="carry on"
                  onSave={n => void save({ yearEndTyped: { [k]: n } })} />
              ))}
            </div>
          </div>

          <div className="rounded-lg border p-4 space-y-3" style={card}>
            <div className="text-white font-semibold text-sm">Depreciation and tax</div>
            <label className="flex flex-col gap-1 text-xs" style={muted}>Depreciate purchases over
              <select className={inp} style={inpStyle} disabled={!edit} value={s.depYears} onChange={e => void save({ depYears: Number(e.target.value) })}>
                <option value={0}>Off (purchases only in the cash)</option>
                {[2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25].map(n => <option key={n} value={n}>{n} years, straight line</option>)}
              </select>
            </label>
            <Num label="A year's depreciation on what's held at the start" value={s.depOpening} disabled={!edit} width="w-full" onSave={n => void save({ depOpening: n ?? 0 })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!edit} checked={s.aia} onChange={e => void save({ aia: e.target.checked })} /> Purchases come off taxable profit in full (Annual Investment Allowance)</label>
            <p className="text-xs" style={muted}>Cars don&apos;t get the allowance; untick it if most of the purchases are cars.</p>
            <Num label={`Associated companies (for the corporation tax limits; blank = ${s.associatedDefault}, the other companies in the Hub)`} value={s.associatedTyped ? s.associated : null} disabled={!edit} width="w-24" placeholder={String(s.associatedDefault)}
              onSave={n => void save({ associated: n })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!edit} checked={s.ctAuto !== false} onChange={e => void save({ ctAuto: e.target.checked })} /> Pay last year&apos;s corporation tax automatically</label>
            <p className="text-xs" style={muted}>
              Corporation tax owed at the start ({fmtMoney(s.start.ct ?? 0, { whole: true })}) goes out 9 months and a day after last year end, as a line on the Weekly cash.
              It&apos;s left off if a line on 2110 is typed, so it&apos;s never paid twice.
            </p>
            <Num label={v.follow?.on ? "Trading losses brought forward (from the year before)" : "Trading losses brought forward"} value={s.lossesBrought ?? 0} disabled={!edit || !!v.follow?.on} width="w-full"
              onSave={n => void save({ lossesBrought: n ?? 0 })} />
          </div>
          {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
        </div>
      </div>
    </div>
  );
}
