"use client";
// Send several sales invoices at once (6 Dec 2026). Finance checks who each one goes to first; then
// each is numbered (if it's a draft), made into its PDF and emailed from finance@, one after another,
// using the same email as sending it on its own.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { Invoice } from "./financeTypes";

type Row = { id: number; party: string; number: string | null; gross: number; credit: boolean; to: string; sentAt: string | null; state: "ready" | "sending" | "sent" | "failed"; error?: string };

const inp = "w-full rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function BulkSendInvoices({ invoices, onClose, onDone }: { invoices: Invoice[]; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [running, setRunning] = useState(false);
  const [from, setFrom] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all(invoices.map(async i => {
      const d = await fetch(`/api/invoices/${i.id}/send`).then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (d?.from) setFrom(d.from);
      return { id: i.id, party: i.client?.name ?? i.party, number: i.number ?? null, gross: i.netAmount + i.vatAmount, credit: i.kind === "credit", to: d?.to ?? "", sentAt: d?.sentAt ?? null, state: "ready" as const };
    })).then(r => { if (live) setRows(r); });
    return () => { live = false; };
  }, [invoices]);

  const set = (id: number, x: Partial<Row>) => setRows(rs => rs?.map(r => (r.id === id ? { ...r, ...x } : r)) ?? null);

  async function sendAll() {
    if (!rows) return;
    setRunning(true);
    const pdfLib = await import("@/lib/salesInvoicePdf");
    for (const row of rows) {
      if (row.state === "sent" || !row.to.trim()) continue;
      set(row.id, { state: "sending", error: undefined });
      try {
        if (!row.number) {
          const r = await fetch(`/api/invoices/${row.id}/issue`, { method: "POST" });
          if (!r.ok) throw new Error(await errOf(r));
          set(row.id, { number: (await r.json()).number ?? null });
        }
        // The email as it reads once numbered, then the PDF
        const d = await fetch(`/api/invoices/${row.id}/send`).then(r => (r.ok ? r.json() : Promise.reject(new Error("Couldn't get the email"))));
        const pdf = await pdfLib.invoicePdfBase64(row.id);
        const r = await fetch(`/api/invoices/${row.id}/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: row.to, subject: d.subject, body: d.body, pdf }) });
        if (!r.ok) throw new Error(await errOf(r));
        set(row.id, { state: "sent" });
      } catch (e) {
        set(row.id, { state: "failed", error: e instanceof Error ? e.message : "It didn't send" });
      }
    }
    setRunning(false);
    onDone();
  }

  const ready = rows?.filter(r => r.state !== "sent" && r.to.trim()).length ?? 0;
  const noEmail = rows?.filter(r => !r.to.trim()).length ?? 0;
  const finished = !!rows && !running && rows.some(r => r.state === "sent" || r.state === "failed");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Send invoices">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border p-4 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <h2 className="text-lg font-semibold text-white">Send {invoices.length} invoice{invoices.length === 1 ? "" : "s"}</h2>
        <p className="text-sm" style={muted}>
          Check who each one goes to. Drafts get the next number first. Each goes with its PDF and the usual email{from ? `, from ${from}` : ""}.
          {noEmail > 0 && <span style={{ color: "#fbbf24" }}> {noEmail} ha{noEmail === 1 ? "s" : "ve"} no email address and won&apos;t be sent unless you add one.</span>}
        </p>
        {!rows ? <p className="text-sm" style={muted}>Loading…</p> : (
          <ul className="space-y-2">
            {rows.map(r => (
              <li key={r.id} className="rounded border p-2 space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium text-white">{r.party}</span>
                  <span style={muted}>{r.credit ? "Credit note" : "Invoice"} {r.number ?? "(draft)"} · {fmtMoney(r.gross)}{r.sentAt ? ` · sent before on ${fmtDate(r.sentAt)}` : ""}</span>
                  <span className="ml-auto text-xs" style={{ color: r.state === "sent" ? "#10b981" : r.state === "failed" ? "#f87171" : "var(--psg-muted)" }}>
                    {r.state === "sent" ? "Sent" : r.state === "sending" ? "Sending…" : r.state === "failed" ? "Didn't send" : ""}
                  </span>
                </div>
                <label className="sr-only" htmlFor={`bulk-to-${r.id}`}>Email to for {r.party}</label>
                <input id={`bulk-to-${r.id}`} className={inp} style={inpStyle} value={r.to} disabled={running || r.state === "sent"} onChange={e => set(r.id, { to: e.target.value })} placeholder="accounts@client.co.uk" />
                {r.error && <p className="text-xs text-red-400">{r.error}</p>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={running} className="px-3 py-1.5 rounded text-sm border disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{finished ? "Close" : "Cancel"}</button>
          {!finished || ready > 0 ? (
            <button type="button" onClick={sendAll} disabled={running || !ready} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
              {running ? "Sending…" : `Send ${ready}`}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
