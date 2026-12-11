"use client";
// Inter-company past months (stage 6, 11 Dec 2026): every month with its totals, status, approvals and
// invoice numbers. Open goes to the month (lines, steps, history); Statement saves its PDF.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { monthName, other, type Co, type Totals } from "@/lib/intercompanyCore";
import { STATUS, saveStatement, type MonthView } from "./IntercompanyMonth";

type Row = {
  month: string; status: string; totals: Totals; late: boolean;
  approvals: Record<Co, { by: string | null; at: string } | null>;
  dueDate: string | null; sentAt: string | null; invoicedAt: string | null; paidAt: string | null;
  numbers: Record<string, string | null>;
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const bd = { borderColor: "var(--psg-card-border)" };
const btn = "px-2.5 py-1 rounded text-xs font-medium border disabled:opacity-50";
const quiet = { borderColor: "var(--psg-card-border)", color: "#fff" };
const TONE: Record<string, { backgroundColor: string; color: string }> = {
  draft: { backgroundColor: "var(--psg-dark-bg)", color: "var(--psg-muted)" },
  approved: { backgroundColor: "#13284A", color: "#8DB8FF" }, sent: { backgroundColor: "#2A2410", color: "#F2C46B" },
  invoiced: { backgroundColor: "#2A2410", color: "#F2C46B" }, paid: { backgroundColor: "#123B2C", color: "#7FE0A8" },
};

export default function IntercompanyPast({ onOpen }: { onOpen: (month: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [making, setMaking] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/intercompany/history").then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) setErr(d.error ?? "Couldn't load the months"); else setRows(d.months); }).catch(() => setErr("Couldn't load the months"));
  }, []);
  const statement = async (month: string) => {
    setMaking(month); setErr("");
    try {
      const r = await fetch(`/api/intercompany/months?month=${month}`);
      const v = await r.json() as MonthView;
      if (!r.ok || !v.drafted) { setErr("Couldn't make that statement"); return; }
      await saveStatement(v);
    } finally { setMaking(null); }
  };
  if (err && !rows) return <p className="text-sm text-red-400" role="alert">{err}</p>;
  if (!rows) return <p className="text-sm" style={muted}>Loading…</p>;
  if (!rows.length) return <div className="rounded-lg border p-4 text-sm" style={card}><p className="text-white">No months yet.</p><p style={muted}>Each month appears here once it&apos;s drafted, and stays with its statement, approvals and invoice numbers.</p></div>;
  const net = (t: Totals) => (t.owes ? `${t.owes} pays ${other(t.owes)} ${fmtMoney(t.netDue)}` : "Nothing to pay");
  const approved = (r: Row) => (["PSG", "TWS"] as Co[]).map(c => <span key={c} className="block">{c}: {r.approvals[c] ? r.approvals[c]!.by : "not yet"}</span>);
  const invoices = (r: Row) => [r.numbers.psgSalesNo, r.numbers.twsSalesNo, r.numbers.contraRef && `contra ${r.numbers.contraRef}`].filter(Boolean).join(", ");
  const badge = (r: Row) => (
    <span className="inline-flex gap-1 flex-wrap">
      <span className="text-xs font-semibold px-2 py-0.5 rounded whitespace-nowrap" style={TONE[r.status] ?? TONE.draft}>{STATUS[r.status] ?? r.status}</span>
      {r.late && <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ backgroundColor: "#3B1515", color: "#F28B82" }}>Late</span>}
    </span>
  );
  return (
    <section className="rounded-lg border" style={card} aria-labelledby="ic-past">
      <h3 id="ic-past" className="font-semibold text-white px-4 pt-4">Past months</h3>
      {err && <p className="text-sm text-red-400 px-4 pt-2" role="alert">{err}</p>}
      {/* wide screens: a table */}
      <div className="hidden md:block overflow-x-auto p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider" style={muted}>
              <th className="py-2 pr-3 font-medium">Month</th><th className="py-2 pr-3 font-medium text-right whitespace-nowrap">PSG → TWS</th><th className="py-2 pr-3 font-medium text-right whitespace-nowrap">TWS → PSG</th>
              <th className="py-2 pr-3 font-medium">Net</th><th className="py-2 pr-3 font-medium">Status</th><th className="py-2 pr-3 font-medium">Approved</th><th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.month} className="border-t align-top" style={bd}>
                <td className="py-2 pr-3 text-white font-medium whitespace-nowrap">{monthName(r.month)}</td>
                <td className="py-2 pr-3 text-right text-white whitespace-nowrap">{fmtMoney(r.totals.psg.gross)}</td>
                <td className="py-2 pr-3 text-right text-white whitespace-nowrap">{fmtMoney(r.totals.tws.gross)}</td>
                <td className="py-2 pr-3 text-white">{net(r.totals)}{r.dueDate && !r.paidAt && <span className="block text-xs" style={muted}>due {fmtDate(r.dueDate)}</span>}{r.paidAt && <span className="block text-xs" style={muted}>paid {fmtDate(r.paidAt)}</span>}</td>
                <td className="py-2 pr-3">{badge(r)}{invoices(r) && <span className="block text-xs mt-1" style={muted}>{invoices(r)}</span>}</td>
                <td className="py-2 pr-3 text-xs" style={muted}>{approved(r)}</td>
                <td className="py-2 whitespace-nowrap text-right">
                  <span className="inline-flex gap-1.5">
                    <button type="button" className={btn} style={quiet} onClick={() => onOpen(r.month)} aria-label={`Open ${monthName(r.month)}`}>Open</button>
                    <button type="button" className={btn} style={quiet} disabled={making === r.month} onClick={() => statement(r.month)} aria-label={`Statement PDF for ${monthName(r.month)}`}>{making === r.month ? "Making…" : "Statement"}</button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* phones: cards */}
      <ul className="md:hidden p-4 space-y-3">
        {rows.map(r => (
          <li key={r.month} className="border-t pt-3 text-sm" style={bd}>
            <div className="flex justify-between items-start gap-2"><strong className="text-white">{monthName(r.month)}</strong>{badge(r)}</div>
            <p className="text-white mt-1">{net(r.totals)}</p>
            <p className="text-xs" style={muted}>PSG → TWS {fmtMoney(r.totals.psg.gross)} · TWS → PSG {fmtMoney(r.totals.tws.gross)}</p>
            <div className="text-xs" style={muted}>{approved(r)}</div>
            {invoices(r) && <p className="text-xs" style={muted}>{invoices(r)}</p>}
            <div className="flex gap-2 mt-2">
              <button type="button" className={btn} style={quiet} onClick={() => onOpen(r.month)}>Open</button>
              <button type="button" className={btn} style={quiet} disabled={making === r.month} onClick={() => statement(r.month)}>{making === r.month ? "Making…" : "Statement"}</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
