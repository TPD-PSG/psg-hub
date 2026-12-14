"use client";
// Bulk actions on ticked Sales or Purchase invoices (6 Dec 2026): mark paid, send (sales), give drafts
// their numbers without emailing them (sales, 14 Dec 2026), approve or
// put on a payment run (purchase), and download as a spreadsheet: the ticked ones, or everything the
// filters match.
import { useState } from "react";
import { fmtMoney } from "@/lib/format";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { Invoice } from "./financeTypes";
import { useFinanceViewOnly } from "./viewOnly";
import BulkSendInvoices from "./BulkSendInvoices";
import { londonToday } from "@/lib/today";

const btn = "px-2.5 py-1 rounded text-xs font-medium border disabled:opacity-50";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const today = () => londonToday();
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

/** Saves a file the server makes (CSV), keeping its name. */
export async function saveFile(url: string, fallback: string) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) { await alertDialog(await errOf(r)); return; }
  const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? fallback;
  const href = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}

type Skip = { name: string; why: string };
const said = (done: number, skipped: Skip[], verb: string) =>
  `${done} ${verb}.${skipped.length ? `\n\nLeft alone: ${skipped.map(s => `${s.name} (${s.why})`).join(", ")}` : ""}`;

export default function InvoiceBulkBar({ type, picked, items, query, onClear, onDone }: {
  type: "sales" | "purchase"; picked: Set<number>; items: Invoice[]; query: string; onClear: () => void; onDone: () => void;
}) {
  const viewOnly = useFinanceViewOnly();
  const [busy, setBusy] = useState(false);
  const [paidOn, setPaidOn] = useState<string | null>(null);
  const [payOn, setPayOn] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const chosen = items.filter(i => picked.has(i.id));
  const n = picked.size;
  const total = chosen.reduce((s, i) => s + (i.kind === "credit" ? -1 : 1) * (i.netAmount + i.vatAmount), 0);

  async function bulk(body: Record<string, unknown>, verb: string) {
    setBusy(true);
    const r = await fetch("/api/invoices/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ids: [...picked] }) });
    setBusy(false);
    if (!r.ok) { await alertDialog(await errOf(r)); return; }
    const j = await r.json();
    await alertDialog(said(j.done, j.skipped ?? [], verb));
    onClear(); onDone();
  }
  async function markPaid() {
    if (!paidOn) return;
    if (!(await confirmDialog(`Record a ${type === "sales" ? "payment in" : "payment"} of what's left on each of the ${n} ticked invoice${n === 1 ? "" : "s"}, paid on ${paidOn}?`, { confirmLabel: "Mark paid" }))) return;
    setPaidOn(null);
    await bulk({ action: "paid", paidOn, method: "bank" }, "marked paid");
  }
  async function approveAll() {
    if (!(await confirmDialog(`Approve the ${n} ticked supplier invoice${n === 1 ? "" : "s"} as Finance? Their budget owners won't be asked.`, { confirmLabel: "Approve" }))) return;
    await bulk({ action: "approve" }, "approved");
  }
  // Drafts become real invoices: each gets the next number, oldest first, with the same checks as one on its own
  async function numberAll() {
    const drafts = chosen.filter(i => i.type === "sales" && !i.number && i.status !== "void")
      .sort((a, b) => (a.issueDate ?? "").localeCompare(b.issueDate ?? "") || a.id - b.id);
    if (!drafts.length) { await alertDialog("None of the ticked invoices is a draft."); return; }
    if (!(await confirmDialog(`Give the ${drafts.length} ticked draft${drafts.length === 1 ? "" : "s"} their invoice numbers? They aren't emailed; send them afterwards, or post them yourself. Numbers can't be taken back, only credited.`, { confirmLabel: "Give numbers" }))) return;
    setBusy(true);
    const skipped: Skip[] = [];
    let done = 0;
    for (const d of drafts) {
      const r = await fetch(`/api/invoices/${d.id}/issue`, { method: "POST" }).catch(() => null);
      if (r?.ok) done++; else skipped.push({ name: d.client?.name ?? d.party, why: r ? await errOf(r) : "didn't connect" });
    }
    setBusy(false);
    const left = chosen.length - drafts.length;
    await alertDialog(said(done, skipped, done === 1 ? "draft numbered" : "drafts numbered") + (left ? `\n\n${left} ticked already had a number or were void.` : ""));
    onClear(); onDone();
  }
  async function toRun() {
    if (!payOn) return;
    setBusy(true);
    const r = await fetch("/api/finance/payment-runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payOn, items: [...picked].map(invoiceId => ({ invoiceId })) }) });
    setBusy(false);
    if (!r.ok) { await alertDialog(await errOf(r)); return; }
    const j = await r.json();
    setPayOn(null); onClear();
    await alertDialog(`Payment run ${j.number} made as a draft. Open it under Payment runs to check it, get the Wise file and mark it paid.`);
    onDone();
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm" style={{ backgroundColor: "rgba(91,141,239,0.08)", borderColor: "var(--psg-card-border)" }} role="region" aria-label="Ticked invoices">
      {n > 0 ? (
        <>
          <span className="font-medium text-white">{n} ticked · {fmtMoney(total)}</span>
          <button type="button" onClick={onClear} className="text-xs text-blue-400 hover:text-blue-300">Clear</button>
          <span className="mx-1 h-4 border-l" style={{ borderColor: "var(--psg-card-border)" }} />
          {!viewOnly && <>
          {paidOn === null
            ? <button type="button" disabled={busy} onClick={() => setPaidOn(today())} className={btn} style={{ borderColor: "#10b981", color: "#10b981" }}>Mark paid</button>
            : <span className="flex items-center gap-1">
                <label className="text-xs" style={{ color: "var(--psg-muted)" }} htmlFor="bulk-paid-on">Paid on</label>
                <input id="bulk-paid-on" type="date" max={today()} value={paidOn} onChange={e => setPaidOn(e.target.value)} className="rounded px-2 py-0.5 text-xs text-white border" style={inpStyle} />
                <button type="button" disabled={busy || !paidOn} onClick={markPaid} className={btn} style={{ backgroundColor: "#10b981", borderColor: "#10b981", color: "#fff" }}>Mark paid</button>
                <button type="button" onClick={() => setPaidOn(null)} className="text-xs" style={{ color: "var(--psg-muted)" }}>Cancel</button>
              </span>}
          {type === "sales" && <button type="button" disabled={busy} onClick={numberAll} className={btn} style={{ borderColor: "#16a34a", color: "#4ade80" }} title="Turn drafts into real invoices without emailing them">Give numbers</button>}
          {type === "sales" && <button type="button" disabled={busy} onClick={() => setSending(true)} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Send…</button>}
          {type === "purchase" && <button type="button" disabled={busy} onClick={approveAll} className={btn} style={{ borderColor: "#16a34a", color: "#4ade80" }}>Approve</button>}
          {type === "purchase" && (payOn === null
            ? <button type="button" disabled={busy} onClick={() => setPayOn(today())} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Put on a payment run</button>
            : <span className="flex items-center gap-1">
                <label className="text-xs" style={{ color: "var(--psg-muted)" }} htmlFor="bulk-pay-on">Pay day</label>
                <input id="bulk-pay-on" type="date" value={payOn} onChange={e => setPayOn(e.target.value)} className="rounded px-2 py-0.5 text-xs text-white border" style={inpStyle} />
                <button type="button" disabled={busy || !payOn} onClick={toRun} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Make the run</button>
                <button type="button" onClick={() => setPayOn(null)} className="text-xs" style={{ color: "var(--psg-muted)" }}>Cancel</button>
              </span>)}
          </>}
          <button type="button" disabled={busy} onClick={() => saveFile(`/api/invoices/export?type=${type}&ids=${[...picked].join(",")}`, "invoices.csv")} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Download ticked</button>
        </>
      ) : (
        <span style={{ color: "var(--psg-muted)" }}>Tick invoices to mark them paid, {type === "sales" ? "give drafts their numbers, send them" : "approve them, put them on a payment run"} or download them.</span>
      )}
      <button type="button" onClick={() => saveFile(`/api/invoices/export?${query}`, "invoices.csv")} className="ml-auto text-xs text-blue-400 hover:text-blue-300">Download everything matching as a spreadsheet</button>
      {sending && <BulkSendInvoices invoices={chosen.filter(i => i.type === "sales")} onClose={() => { setSending(false); onClear(); onDone(); }} onDone={() => {}} />}
    </div>
  );
}
