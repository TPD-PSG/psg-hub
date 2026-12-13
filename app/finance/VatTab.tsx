"use client";
// VAT return summary (13 Dec 2026): the HMRC boxes from the Hub's records, to check Sage's return against.
import { useEffect, useState } from "react";
import { fmtMoney } from "@/lib/format";
import { lastQuarter } from "@/lib/vatSummaryCore";

type Res = { from: string; to: string; boxes: Record<string, number> & { parts: Record<string, number> };
  counts: { sales: number; purchases: number; expenses: number; reliefs: number; draftsNotCounted: number; awaitingApproval?: number }; awaitingApprovalVat?: number };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2 py-1.5 text-sm text-white border";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const BOXES: [string, string, boolean][] = [
  ["box1", "VAT due on sales", false], ["box2", "VAT due on EU acquisitions (Northern Ireland only)", false], ["box3", "Total VAT due (1 + 2)", false],
  ["box4", "VAT reclaimed on purchases", false], ["box5", "Net VAT to pay HMRC (3 − 4)", false],
  ["box6", "Total sales, excluding VAT", true], ["box7", "Total purchases, excluding VAT", true], ["box8", "Goods supplied to the EU (Northern Ireland only)", true], ["box9", "Goods bought from the EU (Northern Ireland only)", true],
];
const whole = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

export default function VatTab() {
  const [range, setRange] = useState(lastQuarter);
  // TWS has its own VAT number (13 Dec 2026): one return each
  const [book, setBook] = useState<"psg" | "tws">("psg");
  const [res, setRes] = useState<Res | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/vat?from=${range.from}&to=${range.to}&book=${book}`, { cache: "no-store" })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!live) return; if (r.ok) { setRes(j); setErr(""); } else setErr(j.error ?? "Couldn't work it out"); })
      .catch(() => { if (live) setErr("Couldn't work it out"); });
    return () => { live = false; };
  }, [range, book]);

  return (
    <div className="space-y-4">
      <p className="text-sm max-w-2xl" style={muted}>The VAT return boxes from the Hub&apos;s own records, on the invoice basis: sales and purchase invoices by their date, paid expenses by their date, and VAT reclaimed on bad debts written off. <b className="text-white">Sage 50 is still what you file from</b>: use this to check Sage&apos;s return. Inter-company bills, and anything typed straight into Sage, aren&apos;t here.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Whose VAT return" className="inline-flex rounded border overflow-hidden self-end" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["psg", "tws"] as const).map(b => (
            <button key={b} type="button" aria-pressed={book === b} onClick={() => setBook(b)} className="px-3 py-1.5 text-sm font-medium"
              style={book === b ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { color: "var(--psg-muted)" }}>{b === "tws" ? "TWS" : "PSG"}</button>
          ))}
        </div>
        <label className="text-xs" style={muted}>From<br /><input type="date" className={inp} style={inpStyle} value={range.from} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
        <label className="text-xs" style={muted}>To<br /><input type="date" className={inp} style={inpStyle} value={range.to} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {res && !err && (
        <>
          <div className="rounded-lg border overflow-x-auto" style={card}>
            <table className="w-full text-sm">
              <caption className="sr-only">VAT return boxes</caption>
              <tbody>
                {BOXES.map(([k, label, pounds]) => (
                  <tr key={k} className="border-b last:border-0" style={{ borderColor: "var(--psg-card-border)" }}>
                    <th scope="row" className="text-left font-normal px-4 py-2 whitespace-nowrap" style={muted}>Box {k.slice(3)}</th>
                    <td className="px-2 py-2 text-white">{label}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${k === "box5" ? "font-semibold text-white" : "text-white"}`}>{pounds ? whole(res.boxes[k]) : fmtMoney(res.boxes[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-xs space-y-1" style={muted}>
            <p>Box 1: {fmtMoney(res.boxes.parts.salesVat)} on {res.counts.sales} sales invoice{res.counts.sales === 1 ? "" : "s"} and credit notes{res.boxes.parts.creditVat ? `, less ${fmtMoney(res.boxes.parts.creditVat)} credited` : ""}.</p>
            <p>Box 4: {fmtMoney(res.boxes.parts.purchaseVat)} on {res.counts.purchases} purchase invoice{res.counts.purchases === 1 ? "" : "s"}, {fmtMoney(res.boxes.parts.expenseVat)} on {res.counts.expenses} paid expense{res.counts.expenses === 1 ? "" : "s"}{res.counts.reliefs ? `, ${fmtMoney(res.boxes.parts.reliefVat)} bad debt relief on ${res.counts.reliefs} write-off${res.counts.reliefs === 1 ? "" : "s"}` : ""}.</p>
            {res.counts.draftsNotCounted > 0 && <p style={{ color: "#f59e0b" }}>{res.counts.draftsNotCounted} sales draft{res.counts.draftsNotCounted === 1 ? " is" : "s are"} dated in this period but not numbered yet, so not counted.</p>}
            {(res.counts.awaitingApproval ?? 0) > 0 && <p style={{ color: "#f59e0b" }}>{res.counts.awaitingApproval} supplier invoice{res.counts.awaitingApproval === 1 ? " is" : "s are"} dated in this period but still waiting for approval (£{(res.awaitingApprovalVat ?? 0).toFixed(2)} VAT), so not counted: Sage only gets them once approved.</p>}
          </div>
        </>
      )}
    </div>
  );
}
