"use client";
// Finance › Projections (13 Dec 2026): the whole group's P&L and balance sheet for one year, added up from
// each company's newest version, with one line per company (sales, profit, tax, cash and net assets).
import { fmtMoney } from "@/lib/format";
import { ASSETS, GROUP_LABELS, LIABILITIES, MONTH_NAMES, type Group } from "@/lib/projectionsPL";
import type { GroupBS, GroupSummary } from "@/lib/projectionsGroupAccounts";
import type { PL } from "./ProjectionsAccounts";
import { useGridHover } from "./useGridHover";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const red = "#f87171";
const nameBg = { backgroundColor: "var(--psg-card-bg)" };
const cell = (n: number | null) => (n == null || !Math.round(n) ? "" : Math.round(n).toLocaleString("en-GB"));
const whole = (n: number) => fmtMoney(n, { whole: true });
const LABEL = { sales: "Sales", cos: "Cost of sales", overheads: "Overheads" } as const;
const rowHead = "px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide";

function Tile({ label, n, sign }: { label: string; n: number; sign?: boolean }) {
  return <div className="rounded border p-2" style={card}><div className="text-xs" style={muted}>{label}</div><div className="text-lg font-semibold" style={{ color: sign && n < 0 ? red : "#fff" }}>{whole(n)}</div></div>;
}

/** One line per company, with the group's total underneath. */
function Companies({ rows, show, group }: { rows: GroupSummary[]; show: "pl" | "bs"; group?: Partial<Record<keyof GroupSummary, number>> }) {
  const cols: { k: keyof GroupSummary; t: string }[] = show === "pl"
    ? [{ k: "sales", t: "Sales" }, { k: "gross", t: "Gross profit" }, { k: "net", t: "Profit before tax" }, { k: "tax", t: "Corporation tax" }, { k: "afterTax", t: "Profit after tax" }]
    : [{ k: "cashEnd", t: "Cash at the year end" }, { k: "netAssetsEnd", t: "Net assets at the year end" }];
  const own = (k: keyof GroupSummary) => rows.reduce((t, r) => t + Number(r[k]), 0);
  const sum = (k: keyof GroupSummary) => group?.[k] ?? own(k);
  const taken = cols.some(c => Math.round(own(c.k) - sum(c.k)) !== 0);
  return (
    <div className="rounded-lg border overflow-x-auto" style={card}>
      <table className="w-full text-sm">
        <thead><tr className="text-xs" style={muted}>
          <th scope="col" className="px-3 py-2 text-left font-medium">Company</th>
          {cols.map(c => <th key={c.k} scope="col" className="px-3 py-2 text-right font-medium">{c.t}</th>)}
        </tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.entityId} className="border-t" style={border}>
              <th scope="row" className="px-3 py-1.5 text-left font-normal text-white">{r.name} <span className="text-xs" style={muted}>{r.label}</span>
                {show === "bs" && !r.balances && <span className="ml-2 text-xs" style={{ color: red }}>doesn&apos;t balance</span>}</th>
              {cols.map(c => { const n = Number(r[c.k]); return <td key={c.k} className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap" style={{ color: n < 0 ? red : undefined }}>{whole(n)}</td>; })}
            </tr>
          ))}
          {taken && (
            <tr className="border-t" style={border}>
              <th scope="row" className="px-3 py-1.5 text-left font-normal" style={muted}>Money between the companies</th>
              {cols.map(c => { const n = sum(c.k) - own(c.k); return <td key={c.k} className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap" style={muted}>{Math.round(n) ? whole(n) : "–"}</td>; })}
            </tr>
          )}
          <tr className="border-t" style={border}>
            <th scope="row" className="px-3 py-1.5 text-left font-semibold text-white">Whole group</th>
            {cols.map(c => { const n = sum(c.k); return <td key={c.k} className="px-3 py-1.5 text-right tabular-nums font-semibold whitespace-nowrap" style={{ color: n < 0 ? red : "#fff" }}>{whole(n)}</td>; })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export type InterPair = { from: number; to: number; fromName: string; toName: string; paid: number; got: number; matches: boolean };
export type Relief = { available: number; used: { entityId: number; name: string; set: number; taxBefore: number; taxAfter: number }[]; saving: number; left: number };

export function GroupPL({ pl, summary, names, inter = [], relief }: { pl: PL; summary: GroupSummary[]; names: Record<string, string>; inter?: InterPair[]; relief?: Relief }) {
  const row = (label: React.ReactNode, months: (number | null)[], total: number | null, o: { strong?: boolean; sign?: boolean; key?: string } = {}) => (
    <tr key={o.key} className="border-t" style={border}>
      <th scope="row" className={`sticky left-0 px-3 py-1 text-left whitespace-nowrap ${o.strong ? "font-semibold text-white" : "font-normal"}`} style={nameBg}>{label}</th>
      {months.map((n, i) => <td key={i} className={`px-2 py-1 text-right tabular-nums ${o.strong ? "font-semibold" : ""}`} style={{ color: o.sign && n != null && n < 0 ? red : o.strong ? "#fff" : undefined }}>{cell(n)}</td>)}
      <td className={`px-3 py-1 text-right tabular-nums ${o.strong ? "font-semibold" : ""}`} style={{ color: o.sign && total != null && total < 0 ? red : "#fff" }}>{total == null ? "" : cell(total) || "–"}</td>
    </tr>
  );
  const gridRef = useGridHover();
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        <Tile label="Group sales" n={pl.sections[0].total} />
        <Tile label="Gross profit" n={pl.grossTotal} sign />
        <Tile label="Profit before tax" n={pl.netTotal} sign />
        <Tile label="Profit after tax" n={pl.afterTax ?? pl.netTotal} sign />
      </div>
      <Companies rows={summary} show="pl" group={{ sales: pl.sections[0].total, gross: pl.grossTotal, net: pl.netTotal, tax: pl.ct?.tax ?? 0, afterTax: pl.afterTax ?? pl.netTotal }} />
      {inter.length > 0 && (
        <div className="rounded-lg border p-3 text-sm space-y-1" style={card}>
          <div className="text-white font-semibold text-sm">Money between the companies (taken out)</div>
          {inter.map(p => (
            <p key={`${p.from}>${p.to}`} style={{ color: p.matches ? "var(--psg-muted)" : "#fbbf24" }}>
              {p.fromName} → {p.toName}: {p.fromName} pays {whole(p.paid)}, {p.toName} gets {whole(p.got)}{p.matches ? "" : `. These don't agree (${whole(Math.abs(p.paid - p.got))} apart): tag the line on the other company's projection, or check the figures.`}
            </p>
          ))}
        </div>
      )}
      {relief && relief.available > 0 && (
        <div className="rounded-lg border p-3 text-sm space-y-1" style={card}>
          <div className="text-white font-semibold text-sm">Group relief</div>
          <p style={muted}>
            {whole(relief.available)} of this year&apos;s losses {relief.saving > 0
              ? <>could come off {relief.used.map(u => `${u.name}'s profit (${whole(u.set)})`).join(" and ")}, saving about <b className="text-white">{whole(relief.saving)}</b> of corporation tax.</>
              : <>could go against another company&apos;s profit, but none has a taxable profit this year.</>}
            {" "}Only if the companies are a 75% group: check with the accountant. A loss used this way isn&apos;t carried forward too, so it would come off that company&apos;s losses carried to next year. The figures above don&apos;t include it.
          </p>
        </div>
      )}
      <div className="rounded-lg border overflow-auto" style={card}>
        <table ref={gridRef} className="proj-grid text-xs border-separate border-spacing-0 w-full">
          <thead><tr style={muted}>
            <th scope="col" className="sticky left-0 px-3 py-1.5 text-left font-medium min-w-[16rem]" style={nameBg}>Sage code</th>
            {MONTH_NAMES.map(m => <th key={m} scope="col" className="px-2 py-1.5 text-right font-medium">{m}</th>)}
            <th scope="col" className="px-3 py-1.5 text-right font-medium">Year</th>
          </tr></thead>
          <tbody>
            {pl.sections.map(s => [
              <tr key={`${s.key}-h`}><th scope="rowgroup" colSpan={14} className={rowHead} style={muted}>{LABEL[s.key]}</th></tr>,
              ...s.rows.map(r => row(<><span style={muted}>{r.code}</span> <span className="text-white">{names[r.code] ?? ""}</span></>, r.months, r.total, { key: r.code })),
              ...pl.extras.filter(e => e.section === s.key).map(e => row(<><span style={muted}>{e.code}</span> <span className="text-white italic">{e.label}</span></>, e.months, e.total, { key: `x-${e.code}-${e.label}` })),
              !s.rows.length && !pl.extras.some(e => e.section === s.key) ? <tr key={`${s.key}-none`}><td colSpan={14} className="px-3 py-1" style={muted}>None</td></tr> : null,
              row(`Total ${LABEL[s.key].toLowerCase()}`, s.months, s.total, { strong: true, key: `${s.key}-t` }),
              s.key === "cos" ? row("Gross profit", pl.gross, pl.grossTotal, { strong: true, sign: true, key: "gross" }) : null,
            ])}
            <tr><td colSpan={14} className="pt-2" /></tr>
            {row("Net profit before tax", pl.net, pl.netTotal, { strong: true, sign: true, key: "net" })}
            {pl.ct && row(<>Corporation tax <span style={muted}>(each company&apos;s estimate)</span></>, Array(12).fill(null), pl.ct.tax, { key: "ct" })}
            {row("Profit after tax", Array(12).fill(null), pl.afterTax ?? pl.netTotal, { strong: true, sign: true, key: "after" })}
          </tbody>
        </table>
      </div>
      <p className="text-xs" style={muted}>
        Each company&apos;s P&amp;L added up, Sage code by Sage code: counted when paid and without VAT, as on each company&apos;s own P&amp;L tab. Corporation tax is each
        company&apos;s own estimate added up (group relief is shown on its own, above). Lines marked as money to or from another group company are taken out of the
        group&apos;s sales and costs; mark them in each line&apos;s settings on the Weekly cash.
      </p>
    </div>
  );
}

export function GroupBSView({ bs, summary }: { bs: GroupBS; summary: GroupSummary[] }) {
  const of = (g: Group) => bs.rows.find(r => r.group === g) ?? { start: 0, end: 0 };
  const row = (g: Group) => { const r = of(g); return line(GROUP_LABELS[g], r, false, g); };
  const line = (label: string, r: { start: number; end: number }, strong = true, key?: string) => (
    <tr key={key ?? label} className="border-t" style={border}>
      <th scope="row" className={`px-3 py-1.5 text-left ${strong ? "font-semibold text-white" : "font-normal"}`}>{label}</th>
      {[r.start, r.end].map((n, i) => <td key={i} className={`px-3 py-1.5 text-right tabular-nums ${strong ? "font-semibold" : ""}`} style={{ color: n < 0 ? red : strong ? "#fff" : undefined }}>{cell(n) || "–"}</td>)}
    </tr>
  );
  const ok = Math.abs(bs.check) < 1;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        <Tile label="Cash at the year end" n={bs.cash.end} sign />
        <Tile label="Total assets" n={bs.assets.end} />
        <Tile label="Total owed" n={bs.liabilities.end} />
        <Tile label="Net assets" n={bs.net.end} sign />
      </div>
      <Companies rows={summary} show="bs" />
      <div className="rounded-lg border overflow-x-auto" style={card}>
        <table className="w-full text-sm">
          <thead><tr className="text-xs" style={muted}>
            <th scope="col" className="px-3 py-2 text-left font-medium">Whole group</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Start of the year</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Year end</th>
          </tr></thead>
          <tbody>
            <tr><th scope="rowgroup" colSpan={3} className={rowHead} style={muted}>What the group has</th></tr>
            {ASSETS.map(row)}
            {line("Cash at the bank", bs.cash, false)}
            {line("Total assets", bs.assets)}
            <tr><th scope="rowgroup" colSpan={3} className={rowHead} style={muted}>What it owes</th></tr>
            {LIABILITIES.map(row)}
            {line("Total owed", bs.liabilities)}
            {line("Net assets", bs.net)}
            <tr><th scope="rowgroup" colSpan={3} className={rowHead} style={muted}>Paid for by</th></tr>
            {row("capital")}{row("reserves")}
            {line("Total equity", bs.equity)}
          </tbody>
        </table>
        <p className="px-3 py-2 text-xs" style={{ color: ok ? "#4ade80" : red }} role="status">
          {ok ? "It balances: net assets equal the equity." : `Out by ${fmtMoney(bs.check)}: one of the companies doesn't balance (see above).`}
        </p>
        <p className="px-3 pb-3 text-xs" style={muted}>
          Each company&apos;s balance sheet added up, line by line. Money one company owes another isn&apos;t taken out, and neither are shares one company holds in another.
        </p>
      </div>
    </div>
  );
}
