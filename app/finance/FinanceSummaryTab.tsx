"use client";
// Finance summary front page (13 Dec 2026, Toby): four headline figures and everything waiting, each
// going to the tab where it's dealt with.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { FinanceTab } from "./financeTypes";

export type FinanceSummary = {
  owed: number; overdue: number; overdueCount: number; toPay: number; toPayCount: number;
  vat: { from: string; to: string; due: string };
  waiting: { bank: number; emailed: number; payruns: number; approvals: number; drafts: number; todos: number };
};
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };

export default function FinanceSummaryTab({ s, go }: { s: FinanceSummary | null; go: (t: FinanceTab) => void }) {
  const [vat, setVat] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/vat", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (live && j) setVat(j.boxes.box5); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!s) return <p className="text-sm" style={muted}>Loading…</p>;
  const w = s.waiting;
  const tiles: { label: string; value: string; note: string; tab: FinanceTab; red?: boolean }[] = [
    { label: "Owed to us", value: fmtMoney(s.owed), note: s.overdue > 0 ? `${fmtMoney(s.overdue)} overdue (${s.overdueCount})` : "Nothing overdue", tab: "owed", red: s.overdue > 0 },
    { label: "To pay this week", value: fmtMoney(s.toPay), note: `${s.toPayCount} supplier invoice${s.toPayCount === 1 ? "" : "s"} due in the next 7 days, overdue included`, tab: "payruns" },
    { label: "To reconcile", value: String(w.bank), note: w.bank === 1 ? "Wise payment in or out to reconcile" : "Wise payments in and out to reconcile", tab: "bank" },
    { label: `VAT ${fmtDate(s.vat.from)} – ${fmtDate(s.vat.to)}`, value: vat == null ? "…" : vat < 0 ? `${fmtMoney(-vat)} back` : fmtMoney(vat), note: `Return and payment due ${fmtDate(s.vat.due)}`, tab: "vat" },
  ];
  const all: { n: number; text: string; tab: FinanceTab }[] = [
    { n: w.emailed, text: "invoices emailed in to file", tab: "emailed" },
    { n: w.approvals, text: "supplier invoices waiting for the budget owner's OK", tab: "purchase" },
    { n: w.payruns, text: "payment runs not paid yet", tab: "payruns" },
    { n: w.bank, text: "Wise payments in and out to reconcile", tab: "bank" },
    { n: w.drafts, text: "repeating invoices made as drafts, to check and send", tab: "sales" },
    { n: w.todos, text: "invoices to raise on the to-do list", tab: "todo" },
  ];
  const list = all.filter(x => x.n > 0);
  return (
    <div className="space-y-5">
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map(t => (
          <button key={t.label} type="button" onClick={() => go(t.tab)} className="rounded-lg border p-4 text-left hover:opacity-90" style={card}>
            <p className="text-xs uppercase tracking-wide" style={muted}>{t.label}</p>
            <p className="text-2xl font-semibold text-white mt-1">{t.value}</p>
            <p className="text-xs mt-1" style={t.red ? { color: "#f87171" } : muted}>{t.note}</p>
          </button>
        ))}
      </div>
      <section className="rounded-lg border p-4" style={card} aria-label="Waiting">
        <h3 className="font-semibold text-white mb-2">Waiting</h3>
        {list.length ? (
          <ul className="divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
            {list.map(x => (
              <li key={x.text} className="py-2 flex items-center gap-3 text-sm">
                <span className="min-w-8 text-center rounded-full px-2 py-0.5 text-xs font-semibold" style={{ backgroundColor: "rgba(245,158,11,0.15)", color: "#fbbf24" }}>{x.n}</span>
                <span className="text-white">{x.text}</span>
                <button type="button" onClick={() => go(x.tab)} className="ml-auto text-xs text-blue-400">Open</button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm" style={muted}>Nothing waiting.</p>}
      </section>
    </div>
  );
}
