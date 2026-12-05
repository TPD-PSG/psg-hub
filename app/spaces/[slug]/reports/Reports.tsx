"use client";
// Rentals & Crew reports (3 Dec 2026). Revenue by month, client and category (quotes shown apart as
// pipeline); margin hire by hire; kit use (unit-days booked against unit-days owned); and crew booked.
// A hire counts in the month its kit goes out. Every table downloads as CSV or PDF.
import { useCallback, useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import type { RentalReport } from "@/lib/rentalReports";
import { card, h2, muted, btnLine, input, label as lbl } from "@/lib/twsUi";
import { RentalsHeader, Chip, api, th, td } from "@/components/rentals/shared";
import { gbp, day } from "@/components/rentals/format";
import { downloadCsv, downloadPdf, type ReportTable } from "@/lib/reportExport";

type Tab = "revenue" | "margin" | "kit" | "crew";
type Fmt = "money" | "pct" | "int" | "text" | "month" | "date";
type Col = { label: string; fmt: Fmt };
type Report = RentalReport & { space: { name: string } };
const TABS: [Tab, string][] = [["revenue", "Revenue"], ["margin", "Margin"], ["kit", "Kit use"], ["crew", "Crew"]];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
function presets() {
  const n = new Date(), y = n.getUTCFullYear(), m = n.getUTCMonth();
  return [
    ["Last 12 months", iso(new Date(Date.UTC(y, m - 11, 1))), iso(new Date(Date.UTC(y, m + 1, 0)))],
    ["This year", `${y}-01-01`, `${y}-12-31`],
    ["Last year", `${y - 1}-01-01`, `${y - 1}-12-31`],
    ["This month", iso(new Date(Date.UTC(y, m, 1))), iso(new Date(Date.UTC(y, m + 1, 0)))],
  ] as const;
}
function show(v: string | number | null, f: Fmt) {
  if (v == null || v === "") return "—";
  if (f === "money") return gbp(Number(v));
  if (f === "pct") return `${v}%`;
  if (f === "month") return monthName(String(v));
  if (f === "date") return day(String(v));
  return String(v);
}

export default function Reports({ space, tab: tab0 }: { space: SpaceTheme; tab: Tab }) {
  const S = `/api/spaces/${space.slug}/rentals`;
  const [tab, setTab] = useState<Tab>(tab0);
  const [range, setRange] = useState<{ from: string; to: string }>(() => { const p = presets()[0]; return { from: p[1], to: p[2] }; });
  const [r, setR] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    // api() throws if the connection drops; treat that as a failure so busy is always cleared.
    const d = await api<Report>(`${S}/reports?from=${range.from}&to=${range.to}`).catch(() => { void alertDialog("Couldn't reach the Hub. Check your connection and try again."); return null; });
    setBusy(false);
    if (d) setR(d);
  }, [S, range.from, range.to]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches the report when the period changes
  useEffect(() => { load(); }, [load]);
  const pick = (t: Tab) => { setTab(t); window.history.replaceState(null, "", `/spaces/${space.slug}/reports?tab=${t}`); };
  const period = r ? `${day(r.from)} to ${day(r.to)}` : "";
  const subtitle = `${space.name} · ${period} · a hire counts in the month its kit goes out`;

  return (
    <>
      <RentalsHeader space={space} title="Reports" line="Kit use, revenue, margin and crew. Confirmed, out and returned hires count; quotes show as pipeline." />
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-5">
        <section style={card} className="flex flex-col gap-3" aria-label="Period">
          <div className="flex flex-wrap gap-1.5">{presets().map(([l, f, t]) => <Chip key={l} on={range.from === f && range.to === t} onClick={() => setRange({ from: f, to: t })}>{l}</Chip>)}</div>
          <div className="flex gap-3 flex-wrap items-end">
            <div><label style={lbl} htmlFor="rp-from">From</label><input id="rp-from" type="date" style={input} value={range.from} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} /></div>
            <div><label style={lbl} htmlFor="rp-to">To</label><input id="rp-to" type="date" style={input} min={range.from} value={range.to} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} /></div>
            {busy && <span className="text-sm" style={muted}>Working it out…</span>}
          </div>
          {r && <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            <Tile label="Revenue" value={gbp(r.summary.net)} line={`${r.summary.hires} hire${r.summary.hires === 1 ? "" : "s"}, ex VAT`} />
            <Tile label="Margin" value={gbp(r.summary.margin)} line={r.summary.marginPct != null ? `${r.summary.marginPct}% after crew, sub-hires, costs, repairs` : "No revenue yet"} />
            <Tile label="Pipeline" value={gbp(r.summary.pipeline)} line={`${r.summary.quotes} quote${r.summary.quotes === 1 ? "" : "s"} not confirmed`} />
            <Tile label="Kit use" value={r.summary.use != null ? `${r.summary.use}%` : "—"} line="Unit-days booked of unit-days owned" />
            <Tile label="Never out" value={String(r.summary.idle)} line={`product${r.summary.idle === 1 ? "" : "s"} not booked in the period`} />
          </div>}
        </section>

        <div className="flex flex-wrap gap-1.5" role="tablist">{TABS.map(([k, l]) => <Chip key={k} on={tab === k} onClick={() => pick(k)}>{l}</Chip>)}</div>

        {r && tab === "revenue" && <>
          <Table sub={subtitle} file={`Revenue by month ${period}`} t={{ title: "Revenue by month", cols: [{ label: "Month", fmt: "month" }, { label: "Hires", fmt: "int" }, { label: "Revenue", fmt: "money" }, { label: "Costs", fmt: "money" }, { label: "Margin", fmt: "money" }, { label: "Margin %", fmt: "pct" }, { label: "Pipeline (quotes)", fmt: "money" }],
            rows: r.byMonth.map(m => [m.month, m.hires, m.net, m.cost, m.margin, m.marginPct, m.pipeline]),
            total: ["Total", r.summary.hires, r.summary.net, r.summary.cost, r.summary.margin, r.summary.marginPct, r.summary.pipeline], bar: 2 }} />
          <div className="grid gap-5 xl:grid-cols-2">
            <Table sub={subtitle} file={`Revenue by client ${period}`} t={{ title: "By client", cols: [{ label: "Client", fmt: "text" }, { label: "Hires", fmt: "int" }, { label: "Revenue", fmt: "money" }, { label: "Margin", fmt: "money" }, { label: "Margin %", fmt: "pct" }],
              rows: r.byClient.map(c => [c.client, c.hires, c.net, c.margin, c.marginPct]), empty: "No confirmed hires in this period." }} />
            <Table sub={subtitle} file={`Revenue by category ${period}`} t={{ title: "By category", cols: [{ label: "Category", fmt: "text" }, { label: "Revenue", fmt: "money" }, { label: "Share", fmt: "pct" }],
              rows: r.byCategory.map(c => [c.category, c.net, c.share]), empty: "No confirmed hires in this period.", bar: 1 }} />
          </div>
        </>}
        {r && tab === "margin" && <Table sub={subtitle} file={`Margin by hire ${period}`} link={i => `/spaces/${space.slug}/hires?hire=${r.hires[i].id}`} t={{ title: "Margin by hire",
          cols: [{ label: "Hire", fmt: "text" }, { label: "Client", fmt: "text" }, { label: "Goes out", fmt: "date" }, { label: "Revenue", fmt: "money" }, { label: "Charges & crew cost", fmt: "money" }, { label: "Sub-hires", fmt: "money" }, { label: "Travel & stay", fmt: "money" }, { label: "Repairs", fmt: "money" }, { label: "Margin", fmt: "money" }, { label: "Margin %", fmt: "pct" }],
          rows: r.hires.map(h => [`${h.number} ${h.title}`, h.client, String(h.outDate), h.net, h.charges, h.subHires, h.travel, h.repairs, h.margin, h.marginPct]),
          total: ["Total", null, null, r.summary.net, r.hires.reduce((a, h) => a + h.charges, 0), r.hires.reduce((a, h) => a + h.subHires, 0), r.hires.reduce((a, h) => a + h.travel, 0), r.hires.reduce((a, h) => a + h.repairs, 0), r.summary.margin, r.summary.marginPct],
          empty: "No confirmed hires go out in this period.", note: "Costs are what each charge costs us (crew pay included), sub-hire costs, travel and stay (hotels, travel, mileage, per diems, expenses) and the cost of repairs to kit damaged on the hire. What we charged the client for damage is in the revenue." }} />}
        {r && tab === "kit" && <Table sub={subtitle} file={`Kit use ${period}`} t={{ title: "Kit use",
          cols: [{ label: "Product", fmt: "text" }, { label: "Category", fmt: "text" }, { label: "Units", fmt: "int" }, { label: "Unit-days booked", fmt: "int" }, { label: "Use", fmt: "pct" }, { label: "Revenue", fmt: "money" }, { label: "Repairs", fmt: "money" }, { label: "Revenue / value", fmt: "pct" }],
          rows: r.kit.map(k => [k.idle ? `${k.name} (never out)` : k.name, k.category, k.owned, k.unitDays, k.use, k.revenue, k.repairs, k.returnPct]),
          empty: "No kit yet.", bar: 4,
          note: `Use is unit-days booked on confirmed, out and returned hires (less what was sub-hired) out of units in service × ${r.periodDays} days. Revenue / value is the kit's revenue against its replacement cost × units.` }} />}
        {r && tab === "crew" && <Table sub={subtitle} file={`Crew ${period}`} t={{ title: "Crew booked on hires",
          cols: [{ label: "Name", fmt: "text" }, { label: "Jobs", fmt: "int" }, { label: "Hires", fmt: "int" }, { label: "Pay", fmt: "money" }, { label: "Charged", fmt: "money" }, { label: "Margin", fmt: "money" }, { label: "Margin %", fmt: "pct" }],
          rows: r.crew.map(c => [c.name, c.jobs, c.hires, c.pay, c.charged, c.margin, c.marginPct]),
          total: ["Total", r.crewTotals.jobs, null, r.crewTotals.pay, r.crewTotals.charged, Math.round((r.crewTotals.charged - r.crewTotals.pay) * 100) / 100, null],
          empty: "Nobody was booked on a hire in this period.", note: "Each booked job counts once (a day, or an hourly call). Pay is their rate (× hours if hourly); charged is what the client is charged for them." }} />}
      </div>
    </>
  );
}

function Tile({ label, value, line }: { label: string; value: string; line: string }) {
  return (
    <div className="flex flex-col gap-0.5 p-3" style={{ background: "var(--tws-tint)" }}>
      <span className="text-xs font-semibold uppercase tracking-wide" style={muted}>{label}</span>
      <span className="text-2xl font-extrabold">{value}</span>
      <span className="text-xs" style={muted}>{line}</span>
    </div>
  );
}

type TableDef = { title: string; cols: Col[]; rows: (string | number | null)[][]; total?: (string | number | null)[]; empty?: string; note?: string; bar?: number };
function Table({ t, sub, file, link }: { t: TableDef; sub: string; file: string; link?: (i: number) => string }) {
  const out: ReportTable = { title: t.title, columns: t.cols.map(c => ({ label: c.label, right: !["text", "month", "date"].includes(c.fmt) })), rows: t.rows, total: t.total };
  const max = t.bar != null ? Math.max(0, ...t.rows.map(r => Number(r[t.bar!]) || 0)) : 0;
  const right = (c: Col) => !["text", "month", "date"].includes(c.fmt);
  return (
    <section style={card} className="flex flex-col gap-3 min-w-0" aria-label={t.title}>
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <h2 style={h2}>{t.title}</h2>
        {t.rows.length > 0 && <div className="flex gap-2">
          <button type="button" style={btnLine} onClick={() => downloadCsv(out, file)}>Download CSV</button>
          <button type="button" style={btnLine} onClick={() => downloadPdf(out, sub, file, (v, i) => show(v, t.cols[i].fmt))}>Download PDF</button>
        </div>}
      </div>
      {t.rows.length === 0 ? <p className="text-sm" style={muted}>{t.empty ?? "Nothing in this period."}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full" style={{ borderCollapse: "collapse" }}>
            <thead><tr>{t.cols.map(c => <th key={c.label} style={{ ...th, textAlign: right(c) ? "right" : "left" }}>{c.label}</th>)}</tr></thead>
            <tbody>{t.rows.map((row, i) => (
              <tr key={i}>{row.map((v, j) => (
                <td key={j} style={{ ...td, textAlign: right(t.cols[j]) ? "right" : "left", whiteSpace: right(t.cols[j]) ? "nowrap" : undefined }}>
                  {j === 0 && link ? <a href={link(i)} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }}>{show(v, t.cols[j].fmt)}</a> : show(v, t.cols[j].fmt)}
                  {j === t.bar && max > 0 && <span aria-hidden="true" className="block mt-1 ml-auto" style={{ height: 4, width: `${Math.max(2, ((Number(v) || 0) / max) * 100)}%`, maxWidth: 140, background: "var(--tws-accent)" }} />}
                </td>))}</tr>
            ))}</tbody>
            {t.total && <tfoot><tr>{t.total.map((v, j) => <td key={j} style={{ ...td, fontWeight: 800, borderTop: "2px solid var(--tws-char)", textAlign: right(t.cols[j]) ? "right" : "left", whiteSpace: "nowrap" }}>{j === 0 ? String(v) : show(v, t.cols[j].fmt)}</td>)}</tr></tfoot>}
          </table>
        </div>
      )}
      {t.note && <p className="text-xs" style={muted}>{t.note}</p>}
    </section>
  );
}
