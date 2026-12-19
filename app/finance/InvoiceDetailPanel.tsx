// Finance invoice detail side panel. Proper sales invoices (6 Dec 2026): its number, lines, PDF,
// "Send to client", credit notes; payments (part or whole) for sales and purchase invoices. Drafts
// delete; anything else is voided with a reason. The supplier's own file on a typed-in purchase
// invoice, and the invoice's history (every change, who and when).
"use client";
import { SentCopies } from "./SentDocumentsTab";
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { fromGbp } from "@/lib/currencyCore";
import { fmtDate, fmtMoney as fmt } from "@/lib/format";
import { alertDialog, confirmDialog, promptDialog } from "@/components/Dialogs";
import { vatLabel } from "@/lib/salesInvoiceCore";
import type { Invoice } from "./financeTypes";
import { inp, inpStyle, isDraftInvoice, isOverdue } from "./financeTypes";
import { useFinanceViewOnly } from "./viewOnly";
import { londonToday } from "@/lib/today";
import { sheetFileName, type SheetGroup } from "@/lib/crewExpenseSheet";

type Props = {
  selectedInv: Invoice;
  setSelectedInv: Dispatch<SetStateAction<Invoice | null>>;
  invStatuses: { key: string; label: string; color: string }[];
  setInvStatus: (inv: Invoice, status: string) => void;
  openEditInv: (inv: Invoice) => void;
  confirmDelete: number | null;
  setConfirmDelete: Dispatch<SetStateAction<number | null>>;
  delInv: (id: number) => void;
  onChanged?: () => void;
  /** Open under the clicked row in the table (7 Dec 2026), not as a panel down the side. */
  inline?: boolean;
};
type Detail = Omit<Invoice, "lines" | "creditFor" | "client"> & {
  number: string | null; kind: string; paidAmount: number; sentAt: string | null; sentTo: string | null; sentCc?: string | null; bouncedAt?: string | null; bounceNote?: string | null; changedSinceSentAt?: string | null;
  lines: { id: number; description: string; quantity: number; unitPrice: number; vatRate: number }[];
  payments: { id: number; amount: number; paidOn: string; method: string | null; note: string | null; kind?: string; vatRelief?: boolean; by: { name: string } | null }[];
  writtenOffAt?: string | null;
  creditNotes: { id: number; number: string | null; status: string; netAmount: number; vatAmount: number; issueDate: string | null }[];
  creditFor: { id: number; number: string | null; reference: string | null } | null;
  client: { id: number; name: string; billingEmail: string | null } | null;
  voidedBy?: { name: string } | null;
  fileMime?: string | null; fileSize?: number | null;
  sageExport?: { id: number; createdAt: string } | null;
  history?: { id: number; action: string; detail: string | null; at: string; by: { name: string } | null; changes: { field: string; from: string | null; to: string | null }[] }[];
};
const fmtWhen = (s: string) => new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ACTION: Record<string, string> = {
  created: "Created", edited: "Changed", issued: "Numbered", sent: "Emailed", bounced: "Didn't arrive", written_off: "Written off", refund: "Refund", credited: "Credit note", payment: "Payment",
  payment_removed: "Payment taken off", approval: "Approval", void: "Voided", file: "Their file", sage: "Sage", run: "Payment run", linked: "Linked",
};
const today = () => londonToday();
const label = "text-xs font-medium uppercase tracking-wider mb-2";
const btn = "border py-2 px-3 rounded text-sm hover:bg-white/5 disabled:opacity-40";

export default function InvoiceDetailPanel({ selectedInv, setSelectedInv, invStatuses, setInvStatus, openEditInv, confirmDelete, setConfirmDelete, delInv, onChanged, inline }: Props) {
  const [d, setD] = useState<Detail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pay, setPay] = useState<{ amount: string; paidOn: string; method: string; note: string; refund?: boolean } | null>(null);
  const [credit, setCredit] = useState<{ amount: string; reason: string } | null>(null);
  // The email, and the crew expenses sheets that go with it (ticked to attach; 12 Dec 2026)
  const [send, setSend] = useState<{ to: string; cc: string; ccSuggest: { name: string; email: string }[]; subject: string; body: string; from: string | null; rechargePct: number; sheets: (SheetGroup & { attach: boolean })[] } | null>(null);
  const [voiding, setVoiding] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const viewOnly = useFinanceViewOnly();

  const load = useCallback(async () => {
    const r = await fetch(`/api/invoices/${selectedInv.id}`);
    if (r.ok) setD(await r.json());
  }, [selectedInv.id]);
  useEffect(() => {
    let live = true;
    fetch(`/api/invoices/${selectedInv.id}`).then(r => (r.ok ? r.json() : null)).then(x => { if (live && x) setD(x); }).catch(() => {});
    return () => { live = false; };
  }, [selectedInv.id, selectedInv.status, selectedInv.netAmount, selectedInv.paidAmount]);

  const inv = d ?? (selectedInv as Detail);
  const sales = inv.type === "sales", isCredit = inv.kind === "credit";
  const gross = Math.round((inv.netAmount + inv.vatAmount) * 100) / 100;
  const paid = inv.paidAmount ?? 0;
  const isVoid = inv.status === "void";
  // Void ones and "view only" Finance can't be changed (6 Dec 2026)
  const locked = isVoid || viewOnly;
  const left = inv.status === "paid" || isVoid ? 0 : Math.max(0, Math.round((gross - paid) * 100) / 100);
  // Paid more than it's for (a credit note after it was paid): a refund can be recorded (13 Dec 2026)
  const over = sales && !isCredit && !isVoid ? Math.max(0, Math.round((paid - gross) * 100) / 100) : 0;
  const overdue = !isCredit && isOverdue(inv.dueDate, inv.status);
  const changed = async () => { await load(); onChanged?.(); };

  async function call(what: string, url: string, init?: RequestInit) {
    setBusy(what);
    const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
    setBusy(null);
    const j = await r.json().catch(() => ({}));
    // In Sage, emailed or in the closed books: ask why, then try again with the reason (13 Dec 2026)
    if (r.status === 409 && j.needsReason) {
      const reason = await promptDialog(j.error, { confirmLabel: "Go ahead", placeholder: "Why" });
      if (!reason) return null;
      const body = init?.body ? { ...JSON.parse(String(init.body)), reason } : { reason };
      return call(what, url, { ...init, body: JSON.stringify(body) });
    }
    if (!r.ok) { await alertDialog(j.error ?? "That didn't work"); return null; }
    return j;
  }
  async function pdf() {
    setBusy("pdf");
    try { await (await import("@/lib/salesInvoicePdf")).downloadInvoicePDF(inv.id); }
    catch (e) { await alertDialog(e instanceof Error ? e.message : "Couldn't make the PDF"); }
    setBusy(null);
  }
  async function issue() {
    if (!(await confirmDialog(`Give this ${isCredit ? "credit note" : "invoice"} the next number? Once it has one it can't be deleted, only voided, and every change is kept in its history.`, { confirmLabel: "Give it a number" }))) return;
    if (await call("issue", `/api/invoices/${inv.id}/issue`, { method: "POST" })) await changed();
  }
  async function openSend() {
    if (!inv.number) {
      if (!(await confirmDialog(`Sending gives this ${isCredit ? "credit note" : "invoice"} the next number. Once it has one it can't be deleted, only voided, and every change is kept in its history.`, { confirmLabel: "Carry on" }))) return;
      if (!(await call("issue", `/api/invoices/${inv.id}/issue`, { method: "POST" }))) return;
      await changed();
    }
    const j = await call("send", `/api/invoices/${inv.id}/send`);
    if (j) setSend({ to: j.to, cc: "", ccSuggest: j.ccSuggest ?? [], subject: j.subject, body: j.body, from: j.from, rechargePct: j.rechargePct ?? 0, sheets: (j.sheets ?? []).map((g: SheetGroup) => ({ ...g, attach: true })) });
  }
  async function doSend() {
    if (!send) return;
    setBusy("sending");
    let pdfB64 = "";
    let sheets: { name: string; pdf: string }[] = [];
    try {
      pdfB64 = await (await import("@/lib/salesInvoicePdf")).invoicePdfBase64(inv.id);
      const { expenseSheetPdfBase64 } = await import("@/lib/crewExpenseSheetPdf");
      sheets = await Promise.all(send.sheets.filter(g => g.attach).map(g => expenseSheetPdfBase64(g, send.rechargePct)));
    }
    catch { setBusy(null); await alertDialog("Couldn't make the PDFs to attach"); return; }
    setBusy(null);
    const j = await call("sending", `/api/invoices/${inv.id}/send`, { method: "POST", body: JSON.stringify({ to: send.to, cc: send.cc, subject: send.subject, body: send.body, pdf: pdfB64, sheets }) });
    if (j) { setSend(null); await changed(); await alertDialog(`Sent to ${j.sentTo.join(", ")}${j.sentFrom !== "the Hub" ? ` from ${j.sentFrom}` : ""}.`); }
  }
  async function savePayment() {
    if (!pay) return;
    const { refund, ...body } = pay;
    const j = await call("pay", `/api/invoices/${inv.id}/${refund ? "refund" : "payments"}`, { method: "POST", body: JSON.stringify(body) });
    if (j) { setPay(null); await changed(); }
  }
  async function writeOff() {
    const reason = await promptDialog(`Write off the ${fmt(left)} left on ${inv.number} as a bad debt? It's cleared here and the next Sage export credits it to bad debts. Its VAT is reclaimed only once it's 6 months overdue. Why is it being written off?`, { confirmLabel: "Write it off", placeholder: "e.g. company dissolved" });
    if (!reason) return;
    const j = await call("writeoff", `/api/invoices/${inv.id}/write-off`, { method: "POST", body: JSON.stringify({ reason }) });
    if (j) { await changed(); if (j.vatNote) await alertDialog(j.vatNote); }
  }
  async function removePayment(pid: number) {
    if (!(await confirmDialog("Take this payment off? Do this only if it was put in by mistake.", { danger: true, confirmLabel: "Take it off" }))) return;
    if (await call("unpay", `/api/invoices/${inv.id}/payments/${pid}`, { method: "DELETE" })) await changed();
  }
  async function raiseCredit() {
    if (!credit) return;
    const j = await call("credit", `/api/invoices/${inv.id}/credit`, { method: "POST", body: JSON.stringify({ amount: credit.amount, reason: credit.reason }) });
    if (j) { setCredit(null); await changed(); setSelectedInv(j); }
  }

  async function doVoid() {
    if (voiding === null) return;
    const j = await call("void", `/api/invoices/${inv.id}/void`, { method: "POST", body: JSON.stringify({ reason: voiding }) });
    if (j) { setVoiding(null); await changed(); if (j.warning) await alertDialog(j.warning); }
  }
  async function uploadFile(f: File | undefined) {
    if (!f) return;
    setBusy("file");
    const fd = new FormData(); fd.append("file", f);
    const r = await fetch(`/api/invoices/${inv.id}/file`, { method: "POST", body: fd });
    setBusy(null);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "It didn't upload"); return; }
    await changed();
  }
  async function takeOffFile() {
    if (!(await confirmDialog("Take the supplier's file off this invoice?", { danger: true, confirmLabel: "Take it off" }))) return;
    if (await call("file", `/api/invoices/${inv.id}/file`, { method: "DELETE" })) await changed();
  }

  const statusPill = (() => {
    if (isVoid) return { text: isCredit ? "Void credit note" : "Void", color: "#9ca3af" };
    if (isCredit) return { text: inv.number ? "Credit note" : "Draft credit note", color: "#a78bfa" };
    if (inv.status === "paid") return { text: "Paid", color: "#10b981" };
    if (paid > 0) return { text: `Part paid · ${fmt(left)} left`, color: "#f59e0b" };
    const s = invStatuses.find(x => x.key === inv.status);
    return { text: overdue ? "Overdue" : s?.label ?? inv.status, color: overdue ? "#ef4444" : s?.color ?? "#6b7280" };
  })();

  return (
    <div className={inline ? "border rounded-lg flex flex-col max-w-3xl my-1" : "fixed inset-y-0 right-0 w-full max-w-md border-l shadow-2xl flex flex-col z-50"} style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div className="flex items-start justify-between px-5 py-4 border-b gap-3" style={{ borderColor: "var(--psg-card-border)" }}>
        <div className="min-w-0">
          <h2 className="font-semibold text-white truncate">{inv.party}</h2>
          <div className="text-xs mt-0.5 flex flex-wrap gap-x-2" style={{ color: "var(--psg-muted)" }}>
            {isCredit && <span>Credit note</span>}
            <span className="font-mono">{inv.number ?? (sales ? "No number yet" : inv.reference ?? "")}</span>
            {inv.number && inv.reference && <span>Their ref {inv.reference}</span>}
            {inv.creditFor && <button onClick={() => setSelectedInv(inv.creditFor as unknown as Invoice)} className="text-blue-400 hover:text-blue-300">against {inv.creditFor.number ?? inv.creditFor.reference}</button>}
          </div>
        </div>
        <button onClick={() => setSelectedInv(null)} aria-label="Close" className="text-xl leading-none hover:text-white shrink-0" style={{ color: "var(--psg-muted)" }}>×</button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="px-3 py-1 rounded-full text-xs font-medium" style={{ backgroundColor: statusPill.color + "22", color: statusPill.color }}>{statusPill.text}</span>
          {inv.sentAt && <span className="text-xs" style={{ color: "var(--psg-muted)" }}>Emailed {fmtDate(inv.sentAt)}{d?.sentTo ? ` to ${d.sentTo}` : ""}{d?.sentCc ? `, copied to ${d.sentCc}` : ""}</span>}
          {d?.changedSinceSentAt && !d?.bouncedAt && <span className="text-xs font-medium" style={{ color: "#f59e0b" }}>Changed since it was emailed ({fmtDate(d.changedSinceSentAt)}): press Send again so the client has the new one.</span>}
          {d?.bouncedAt && <span className="text-xs font-medium" style={{ color: "#f87171" }}>⚠ The email didn&apos;t arrive ({fmtDate(d.bouncedAt)}). {d.bounceNote} Check the address and press Send again.</span>}
        </div>
        {inv.sentAt && <SentCopies key={inv.id} refKey={`invoice:${inv.id}`} />}

        {isVoid && (
          <div className="rounded-lg border p-3 text-sm" style={{ borderColor: "rgba(156,163,175,0.4)", backgroundColor: "rgba(156,163,175,0.08)" }}>
            <div className="text-white font-medium">Voided{inv.voidedAt ? ` on ${fmtDate(inv.voidedAt)}` : ""}{d?.voidedBy ? ` by ${d.voidedBy.name}` : ""}</div>
            {inv.voidReason && <p className="mt-1" style={{ color: "var(--psg-muted)" }}>{inv.voidReason}</p>}
            <p className="mt-1 text-xs" style={{ color: "var(--psg-muted)" }}>Kept for the record. It doesn&apos;t count in any totals, what&apos;s owed or Sage.</p>
          </div>
        )}

        {/* Lines and totals */}
        <div className="rounded-lg border p-4 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
          {d?.lines?.length ? d.lines.map(l => (
            <div key={l.id} className="flex justify-between gap-3 text-sm">
              <span className="text-white min-w-0">{l.description}<span className="text-xs ml-1" style={{ color: "var(--psg-muted)" }}>{l.quantity !== 1 ? `${l.quantity} × ${fmt(l.unitPrice)} · ` : ""}{vatLabel(l.vatRate)}</span></span>
              <span className="text-white shrink-0">{fmt(Math.round(l.quantity * l.unitPrice * 100) / 100)}</span>
            </div>
          )) : <div className="text-sm text-white">{inv.description}</div>}
          <div className="border-t pt-2 space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="flex justify-between text-sm"><span style={{ color: "var(--psg-muted)" }}>Net</span><span className="text-white">{fmt(inv.netAmount)}</span></div>
            <div className="flex justify-between text-sm"><span style={{ color: "var(--psg-muted)" }}>VAT</span><span className="text-white">{fmt(inv.vatAmount)}</span></div>
            <div className="flex justify-between"><span className="font-semibold text-white">{isCredit ? "Total credit" : "Total"}</span><span className="font-bold text-white text-base">{fmt(gross)}</span></div>
            {inv.currency && inv.currency !== "GBP" && inv.exchangeRate ? (
              <p className="text-xs text-right" style={{ color: "var(--psg-muted)" }}>Invoiced in {inv.currency}: {inv.currency} {fromGbp(gross, inv.exchangeRate).toLocaleString("en-GB", { minimumFractionDigits: 2 })} at {inv.exchangeRate} to £1. Record payments in pounds, as received.</p>
            ) : null}
            {!isCredit && paid > 0 && inv.status !== "paid" && <div className="flex justify-between text-sm"><span style={{ color: "var(--psg-muted)" }}>Paid and credited</span><span className="text-white">−{fmt(paid)}</span></div>}
            {!isCredit && !isVoid && inv.status !== "paid" && <div className="flex justify-between text-sm font-medium"><span style={{ color: "#f59e0b" }}>Left to {sales ? "come in" : "pay"}</span><span style={{ color: "#f59e0b" }}>{fmt(left)}</span></div>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          {inv.production && <div><div className="text-xs" style={{ color: "var(--psg-muted)" }}>Production</div><div className="text-white">{inv.production}</div></div>}
          {inv.issueDate && <div><div className="text-xs" style={{ color: "var(--psg-muted)" }}>Issued</div><div className="text-white">{fmtDate(inv.issueDate)}</div></div>}
          {inv.dueDate && !isCredit && <div><div className="text-xs" style={{ color: "var(--psg-muted)" }}>Due</div><div style={{ color: overdue ? "#ef4444" : "white" }}>{overdue && "⚠ "}{fmtDate(inv.dueDate)}</div></div>}
        </div>

        {/* Budget-owner approval (supplier invoices) */}
        {!sales && inv.approval && (
          <div>
            <div className={label} style={{ color: "var(--psg-muted)" }}>Approval</div>
            {inv.forWhat && <p className="text-sm text-white">For {inv.forWhat}</p>}
            <p className="text-sm" style={{ color: inv.approval === "approved" ? "#10b981" : inv.approval === "queried" ? "#f59e0b" : "#93b4f5" }}>
              {inv.approval === "approved"
                ? `Approved${inv.approvedBy ? ` by ${inv.approvedBy.name}` : ""}${inv.approvedAt ? ` on ${fmtDate(inv.approvedAt)}` : ""}`
                : inv.approval === "queried" ? "Queried" : `Waiting for ${inv.approver?.name ?? (inv.approveProductionId ? "the show's team" : "Finance")} to approve it`}
            </p>
            {inv.approvalNote && <p className="text-sm" style={{ color: "var(--psg-muted)" }}>{inv.approvalNote}</p>}
            <div className="flex gap-3 mt-1">
              {inv.approval !== "approved" && <a href="/approve-invoices" className="text-xs text-blue-400 hover:text-blue-300">Open Invoices to approve</a>}
              {inv.emailedInvoice && <a href={`/api/invoice-approvals/${inv.id}/file`} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-400 hover:text-blue-300">Open their invoice</a>}
            </div>
          </div>
        )}

        {/* The supplier's own invoice, on one Finance typed in */}
        {!sales && !inv.emailedInvoice && !(isVoid && !inv.fileName) && (
          <div>
            <div className={label} style={{ color: "var(--psg-muted)" }}>Their invoice</div>
            {inv.fileName ? (
              <div className="flex items-center gap-3 text-sm flex-wrap">
                <a href={`/api/invoices/${inv.id}/file`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 truncate max-w-[220px]">{inv.fileName}</a>
                {!locked && <label className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer">Replace<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" className="hidden" onChange={e => uploadFile(e.target.files?.[0])} /></label>}
                {!locked && <button onClick={takeOffFile} className="text-xs text-red-400">Take off</button>}
              </div>
            ) : (
              <div>
                <p className="text-sm" style={{ color: "#f59e0b" }}>No PDF: the supplier&apos;s own invoice isn&apos;t on file.</p>
                {!locked && <label className="mt-1 inline-block text-xs text-blue-400 hover:text-blue-300 cursor-pointer">{busy === "file" ? "Uploading…" : "+ Add their PDF or photo"}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" className="hidden" disabled={busy === "file"} onChange={e => uploadFile(e.target.files?.[0])} /></label>}
              </div>
            )}
          </div>
        )}

        {/* Payments */}
        {!isCredit && (
          <div>
            <div className={label} style={{ color: "var(--psg-muted)" }}>Payments</div>
            {d?.payments?.length ? (
              <div className="space-y-1.5">
                {d.payments.map(p => (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-sm group">
                    <span className="text-white">{p.kind === "refund" ? `−${fmt(p.amount)} refund` : p.kind === "write_off" ? `${fmt(p.amount)} written off` : fmt(p.amount)} <span className="text-xs" style={{ color: "var(--psg-muted)" }}>on {fmtDate(p.paidOn)}{p.method ? ` · ${p.method}` : ""}{p.note ? ` · ${p.note}` : ""}{p.by ? ` · ${p.by.name}` : ""}</span></span>
                    {!viewOnly && <button onClick={() => removePayment(p.id)} className="text-xs text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100">Remove</button>}
                  </div>
                ))}
              </div>
            ) : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>{inv.status === "paid" ? "Marked paid before payments were recorded." : "None yet."}</p>}
            {left > 0 && !pay && !viewOnly && (
              <div className="mt-2 flex flex-wrap gap-4">
                <button onClick={() => setPay({ amount: String(left), paidOn: today(), method: "bank", note: "" })} className="text-xs text-blue-400 hover:text-blue-300">+ Record a payment</button>
                {sales && !isCredit && inv.number && <button onClick={writeOff} disabled={busy === "writeoff"} className="text-xs text-red-400 hover:text-red-300">Write off as a bad debt</button>}
              </div>
            )}
            {over > 0 && !pay && !viewOnly && (
              <p className="mt-2 text-xs" style={{ color: "#f59e0b" }}>Overpaid by {fmt(over)} (a credit note after it was paid). <button onClick={() => setPay({ amount: String(over), paidOn: today(), method: "bank", note: "", refund: true })} className="underline text-blue-400">Record a refund</button></p>
            )}
            {pay && (
              <div className="mt-2 rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs" style={{ color: "var(--psg-muted)" }}>Amount (£)<input type="number" step="0.01" min="0" className={inp} style={inpStyle} value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} /></label>
                  <label className="text-xs" style={{ color: "var(--psg-muted)" }}>Paid on<input type="date" max={today()} className={inp} style={inpStyle} value={pay.paidOn} onChange={e => setPay({ ...pay, paidOn: e.target.value })} /></label>
                  <label className="text-xs" style={{ color: "var(--psg-muted)" }}>How<select className={inp} style={inpStyle} value={pay.method} onChange={e => setPay({ ...pay, method: e.target.value })}>
                    <option value="bank">Bank transfer</option><option value="card">Card</option><option value="cheque">Cheque</option><option value="cash">Cash</option><option value="other">Other</option>
                  </select></label>
                  <label className="text-xs" style={{ color: "var(--psg-muted)" }}>Note<input className={inp} style={inpStyle} value={pay.note} onChange={e => setPay({ ...pay, note: e.target.value })} placeholder="optional" /></label>
                </div>
                <div className="flex gap-2">
                  <button onClick={savePayment} disabled={busy === "pay"} className="text-white px-3 py-1.5 rounded text-sm font-medium" style={{ backgroundColor: "#10b981" }}>{pay.refund ? "Save refund" : "Save payment"}</button>
                  <button onClick={() => setPay(null)} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Credit notes */}
        {sales && !isCredit && inv.number && (
          <div>
            <div className={label} style={{ color: "var(--psg-muted)" }}>Credit notes</div>
            {d?.creditNotes?.length ? d.creditNotes.map(c => (
              <button key={c.id} onClick={() => setSelectedInv(c as unknown as Invoice)} className="flex w-full justify-between text-sm hover:bg-white/5 rounded px-1 -mx-1" style={c.status === "void" ? { opacity: 0.55 } : undefined}>
                <span className="text-white">{c.number ?? "Draft credit note"}{c.status === "void" ? " (void)" : ""}</span><span className="text-white">−{fmt(c.netAmount + c.vatAmount)}</span>
              </button>
            )) : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>None.</p>}
            {!credit && !locked && <button onClick={() => setCredit({ amount: "", reason: "" })} className="mt-2 text-xs text-blue-400 hover:text-blue-300">+ Raise a credit note</button>}
            {credit && (
              <div className="mt-2 rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
                <label className="block text-xs" style={{ color: "var(--psg-muted)" }}>Why<input className={inp} style={inpStyle} value={credit.reason} onChange={e => setCredit({ ...credit, reason: e.target.value })} placeholder="e.g. one day's crew cancelled" /></label>
                <label className="block text-xs" style={{ color: "var(--psg-muted)" }}>Amount to credit, inc. VAT (£): blank for all of it<input type="number" step="0.01" min="0" className={inp} style={inpStyle} value={credit.amount} onChange={e => setCredit({ ...credit, amount: e.target.value })} placeholder={fmt(gross)} /></label>
                <p className="text-xs" style={{ color: "var(--psg-muted)" }}>It starts as a draft: check it, then give it a number or send it.</p>
                <div className="flex gap-2">
                  <button onClick={raiseCredit} disabled={busy === "credit"} className="text-white px-3 py-1.5 rounded text-sm font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>Make the draft</button>
                  <button onClick={() => setCredit(null)} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        )}

        {inv.notes && <div><div className={label} style={{ color: "var(--psg-muted)" }}>Notes</div><p className="text-sm whitespace-pre-wrap" style={{ color: "var(--psg-muted)" }}>{inv.notes}</p></div>}

        {/* History: every change, who and when */}
        {d?.history && (
          <div>
            <button onClick={() => setShowHistory(v => !v)} aria-expanded={showHistory} className={`${label} flex items-center gap-1 hover:text-white`} style={{ color: "var(--psg-muted)" }}>
              <span aria-hidden>{showHistory ? "▾" : "▸"}</span> History · {d.history.length}
            </button>
            {showHistory && (d.history.length ? (
              <ol className="space-y-2.5 border-l pl-3" style={{ borderColor: "var(--psg-card-border)" }}>
                {d.history.map(h => (
                  <li key={h.id} className="text-sm">
                    <div className="text-xs" style={{ color: "var(--psg-muted)" }}>{fmtWhen(h.at)}{h.by ? ` · ${h.by.name}` : ""}</div>
                    <div className="text-white"><span className="font-medium">{ACTION[h.action] ?? h.action}</span>{h.detail ? `: ${h.detail}` : ""}</div>
                    {h.changes.length > 0 && (
                      <ul className="text-xs mt-0.5 space-y-0.5" style={{ color: "var(--psg-muted)" }}>
                        {h.changes.map((c, i) => <li key={i}>{c.field}: <span className="line-through">{c.from ?? "blank"}</span> → <span className="text-white">{c.to ?? "blank"}</span></li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Nothing noted yet. Changes are noted from 6 Dec 2026.</p>)}
          </div>
        )}
      </div>

      {/* Send to the client */}
      {send && (
        <div className="border-t p-4 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="text-sm font-semibold text-white">Email {isCredit ? "credit note" : "invoice"} {inv.number}</div>
          <p className="text-xs" style={{ color: "var(--psg-muted)" }}>{send.from ? `Sent from ${send.from}` : "Sent from the Hub, replies to you"}, with the PDF attached. Check it before sending.</p>
          <input aria-label="To" className={inp} style={inpStyle} value={send.to} onChange={e => setSend({ ...send, to: e.target.value })} placeholder="accounts@client.com (commas for more)" />
          <input aria-label="CC" className={inp} style={inpStyle} value={send.cc} onChange={e => setSend({ ...send, cc: e.target.value })} placeholder="CC (optional)" />
          {send.ccSuggest.filter(p => !send.cc.toLowerCase().includes(p.email.toLowerCase())).length > 0 && (
            <p className="text-xs flex flex-wrap gap-2">
              {send.ccSuggest.filter(p => !send.cc.toLowerCase().includes(p.email.toLowerCase())).map(p => (
                <button key={p.email} type="button" className="underline" style={{ color: "var(--psg-blue-light, #93c5fd)" }} onClick={() => setSend({ ...send, cc: [send.cc.trim(), p.email].filter(Boolean).join(", ") })}>+ CC {p.name} (PM)</button>
              ))}
            </p>
          )}
          <input aria-label="Subject" className={inp} style={inpStyle} value={send.subject} onChange={e => setSend({ ...send, subject: e.target.value })} />
          <textarea aria-label="Message" rows={7} className={inp} style={inpStyle} value={send.body} onChange={e => setSend({ ...send, body: e.target.value })} />
          <p className="text-xs" style={{ color: "var(--psg-muted)" }}>The Finance email signature goes underneath.</p>
          {send.sheets.length > 0 && (
            <fieldset className="text-xs space-y-1" style={{ color: "var(--psg-muted)" }}>
              <legend className="mb-1">Also attached: the crew expenses sheet{send.sheets.length === 1 ? "" : "s"}</legend>
              {send.sheets.map((g, i) => (
                <label key={g.project ?? i} className="flex items-center gap-2">
                  <input type="checkbox" checked={g.attach} onChange={e => setSend({ ...send, sheets: send.sheets.map((x, j) => (j === i ? { ...x, attach: e.target.checked } : x)) })} />
                  <span className="text-white">{sheetFileName(g, "pdf")}</span> <span>({g.items.length} claim{g.items.length === 1 ? "" : "s"})</span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="flex gap-2">
            <button onClick={doSend} disabled={!!busy} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy === "sending" ? "Sending…" : "Send"}</button>
            <button onClick={() => setSend(null)} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
          </div>
        </div>
      )}

      {/* Void, with a reason */}
      {voiding !== null && (
        <div className="border-t p-4 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="text-sm font-semibold text-white">Void {isCredit ? "credit note" : "invoice"} {inv.number ?? inv.reference ?? ""}</div>
          <p className="text-xs" style={{ color: "var(--psg-muted)" }}>It&apos;s kept for the record, marked void, and stops counting in totals, what&apos;s owed and Sage. It can&apos;t be undone.</p>
          {d?.sageExport && <p className="text-xs" style={{ color: "#f59e0b" }}>It&apos;s already gone to Sage (export {d.sageExport.id}): void or reverse it in Sage too.</p>}
          <input aria-label="Why it's being voided" className={inp} style={inpStyle} value={voiding} onChange={e => setVoiding(e.target.value)} placeholder="Why, e.g. entered twice" autoFocus />
          <div className="flex gap-2">
            <button onClick={doVoid} disabled={!!busy || voiding.trim().length < 3} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={{ backgroundColor: "#ef4444" }}>{busy === "void" ? "Voiding…" : "Void it"}</button>
            <button onClick={() => setVoiding(null)} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
          </div>
        </div>
      )}

      <div className="px-5 py-4 border-t flex flex-wrap gap-2" style={{ borderColor: "var(--psg-card-border)" }}>
        {sales && <button onClick={pdf} disabled={!!busy} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{busy === "pdf" ? "Making PDF…" : "PDF"}</button>}
        {sales && !send && !locked && <button onClick={openSend} disabled={!!busy} className="text-white py-2 px-3 rounded text-sm font-medium hover:opacity-90 disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>{inv.sentAt ? "Send again" : "Send to client"}</button>}
        {sales && !inv.number && !locked && <button onClick={issue} disabled={!!busy} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }} title="For one you'll post or send yourself">Give it a number</button>}
        {!locked && <button onClick={() => openEditInv(inv)} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Edit</button>}
        {!isCredit && !locked && inv.status !== "paid" && <button onClick={() => setInvStatus(inv, "paid")} className="text-white py-2 px-3 rounded text-sm font-medium hover:opacity-90" style={{ backgroundColor: "#10b981" }}>Mark paid{paid > 0 ? ` (${fmt(left)})` : ""}</button>}
        {locked ? null : !isDraftInvoice(inv) ? (
          voiding === null && <button onClick={() => setVoiding("")} className="border py-2 px-3 rounded text-sm text-red-400 hover:bg-red-900/20" style={{ borderColor: "rgba(239,68,68,0.3)" }}>Void</button>
        ) : confirmDelete === inv.id ? (
          <><button onClick={() => delInv(inv.id)} className="border py-2 px-3 rounded text-sm text-red-400" style={{ borderColor: "rgba(239,68,68,0.3)" }}>{inv.number ? `Yes, delete ${inv.number}` : "Yes, delete"}</button><button onClick={() => setConfirmDelete(null)} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button></>
        ) : (
          <button onClick={() => setConfirmDelete(inv.id)} className="border py-2 px-3 rounded text-sm text-red-400 hover:bg-red-900/20" style={{ borderColor: "rgba(239,68,68,0.3)" }}>Delete</button>
        )}
      </div>
    </div>
  );
}
