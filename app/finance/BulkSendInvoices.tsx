"use client";
// Send several sales invoices at once (6 Dec 2026). Finance checks who each one goes to first; then
// each is numbered (if it's a draft), made into its PDF and emailed from finance@, one after another,
// using the same email as sending it on its own. A client's invoices going to the same address go in
// one email ("Please see attached invoices 3140 and 3144 for payment."), with their crew expenses
// sheets (12 Dec 2026).
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { Invoice } from "./financeTypes";

type Row = { id: number; clientKey: string; cc: string; ccSuggest: { name: string; email: string }[]; party: string; number: string | null; gross: number; credit: boolean; to: string; sentAt: string | null; state: "ready" | "sending" | "sent" | "failed"; error?: string };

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
      return { id: i.id, cc: "", ccSuggest: d?.ccSuggest ?? [], clientKey: i.client?.id ? `c${i.client.id}` : `p${i.party.trim().toLowerCase()}`, party: i.client?.name ?? i.party, number: i.number ?? null, gross: i.netAmount + i.vatAmount, credit: i.kind === "credit", to: d?.to ?? "", sentAt: d?.sentAt ?? null, state: "ready" as const };
    })).then(r => { if (live) setRows(r); });
    return () => { live = false; };
  }, [invoices]);

  const set = (id: number, x: Partial<Row>) => setRows(rs => rs?.map(r => (r.id === id ? { ...r, ...x } : r)) ?? null);

  // One email per client and address
  const groupKey = (r: Row) => `${r.clientKey}|${r.to.split(/[,;]/).map(s => s.trim().toLowerCase()).filter(Boolean).sort().join(",")}`;
  async function sendAll() {
    if (!rows) return;
    setRunning(true);
    const pdfLib = await import("@/lib/salesInvoicePdf");
    const sheetLib = await import("@/lib/crewExpenseSheetPdf");
    const groups = new Map<string, Row[]>();
    for (const row of rows) if (row.state !== "sent" && row.to.trim()) groups.set(groupKey(row), [...(groups.get(groupKey(row)) ?? []), row]);
    for (const group of groups.values()) {
      const ids = group.map(r => r.id);
      for (const r of group) set(r.id, { state: "sending", error: undefined });
      try {
        for (const row of group) {
          if (row.number) continue;
          const r = await fetch(`/api/invoices/${row.id}/issue`, { method: "POST" });
          if (!r.ok) throw new Error(await errOf(r));
          set(row.id, { number: (await r.json()).number ?? null });
        }
        // The email as it reads once numbered, every PDF, and the crew expenses sheets
        const one = ids.length === 1;
        const draftUrl = one ? `/api/invoices/${ids[0]}/send` : `/api/invoices/send-together?ids=${ids.join(",")}`;
        const d = await fetch(draftUrl).then(r => (r.ok ? r.json() : Promise.reject(new Error("Couldn't get the email"))));
        const pdfs: Record<number, string> = {};
        for (const id of ids) pdfs[id] = await pdfLib.invoicePdfBase64(id);
        const sheets = await Promise.all((d.sheets ?? []).map((g: Parameters<typeof sheetLib.expenseSheetPdfBase64>[0]) => sheetLib.expenseSheetPdfBase64(g, d.rechargePct ?? 0)));
        const cc = [...new Set(group.flatMap(r => r.cc.split(/[,;]/).map(s => s.trim()).filter(Boolean)))].join(", ");
        const payload = { to: group[0].to, cc, subject: d.subject, body: d.body, sheets };
        const r = one
          ? await fetch(`/api/invoices/${ids[0]}/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, pdf: pdfs[ids[0]] }) })
          : await fetch("/api/invoices/send-together", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, ids, pdfs }) });
        if (!r.ok) throw new Error(await errOf(r));
        for (const id of ids) set(id, { state: "sent" });
      } catch (e) {
        for (const id of ids) set(id, { state: "failed", error: e instanceof Error ? e.message : "It didn't send" });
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
          Check who each one goes to. Drafts get the next number first. Each goes with its PDF, any crew expenses sheets and the Finance signature{from ? `, from ${from}` : ""}. A client&apos;s invoices to the same address go together in one email.
          {noEmail > 0 && <span style={{ color: "#fbbf24" }}> {noEmail} ha{noEmail === 1 ? "s" : "ve"} no email address and won&apos;t be sent unless you add one.</span>}
        </p>
        {!rows ? <p className="text-sm" style={muted}>Loading…</p> : (
          <ul className="space-y-2">
            {rows.map(r => (
              <li key={r.id} className="rounded border p-2 space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium text-white">{r.party}</span>
                  <span style={muted}>{r.credit ? "Credit note" : "Invoice"} {r.number ?? "(draft)"} · {fmtMoney(r.gross)}{r.sentAt ? ` · sent before on ${fmtDate(r.sentAt)}` : ""}{(() => { const n = r.to.trim() ? rows.filter(x => x.id !== r.id && x.state !== "sent" && x.to.trim() && groupKey(x) === groupKey(r)).length : 0; return n ? ` · in one email with ${n} other${n === 1 ? "" : "s"}` : ""; })()}</span>
                  <span className="ml-auto text-xs" style={{ color: r.state === "sent" ? "#10b981" : r.state === "failed" ? "#f87171" : "var(--psg-muted)" }}>
                    {r.state === "sent" ? "Sent" : r.state === "sending" ? "Sending…" : r.state === "failed" ? "Didn't send" : ""}
                  </span>
                </div>
                <label className="sr-only" htmlFor={`bulk-to-${r.id}`}>Email to for {r.party}</label>
                <input id={`bulk-to-${r.id}`} className={inp} style={inpStyle} value={r.to} disabled={running || r.state === "sent"} onChange={e => set(r.id, { to: e.target.value })} placeholder="accounts@client.co.uk" />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor={`bulk-cc-${r.id}`}>CC for {r.party}</label>
                  <input id={`bulk-cc-${r.id}`} className={inp} style={{ ...inpStyle, flex: "1 1 14rem" }} value={r.cc} disabled={running || r.state === "sent"} onChange={e => set(r.id, { cc: e.target.value })} placeholder="CC (optional)" />
                  {r.ccSuggest.filter(p => !r.cc.toLowerCase().includes(p.email.toLowerCase())).map(p => (
                    <button key={p.email} type="button" disabled={running || r.state === "sent"} className="text-xs underline" style={{ color: "var(--psg-blue-light, #93c5fd)" }} onClick={() => set(r.id, { cc: [r.cc.trim(), p.email].filter(Boolean).join(", ") })}>+ CC {p.name} (PM)</button>
                  ))}
                </div>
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
