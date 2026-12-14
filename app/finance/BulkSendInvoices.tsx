"use client";
// Send several sales invoices at once (6 Dec 2026). Finance checks who each one goes to first; then
// each is numbered (if it's a draft), made into its PDF and emailed from finance@, one after another,
// using the same email as sending it on its own. A client's invoices going to the same address go in
// one email ("Please see attached invoices 3140 and 3144 for payment."), with their crew expenses
// sheets (12 Dec 2026). Shown as one box per email, with its invoices listed inside (14 Dec 2026).
import { useEffect, useRef, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { Invoice } from "./financeTypes";

type Row = { id: number; group: string; clientKey: string; cc: string; ccSuggest: { name: string; email: string }[]; party: string; number: string | null; gross: number; credit: boolean; to: string; sentAt: string | null; state: "ready" | "sending" | "sent" | "failed"; error?: string };

const inp = "w-full rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function BulkSendInvoices({ invoices, onClose, onDone }: { invoices: Invoice[]; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [running, setRunning] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  // Everything went (14 Dec 2026): a big "Sent", then the window closes itself
  const [allSent, setAllSent] = useState<{ emails: number; invoices: number; to: string[] } | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!allSent) return;
    const t = setTimeout(() => closeRef.current(), 2500);
    return () => clearTimeout(t);
  }, [allSent]);

  useEffect(() => {
    let live = true;
    Promise.all(invoices.map(async i => {
      const d = await fetch(`/api/invoices/${i.id}/send`).then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (d?.from) setFrom(d.from);
      return { id: i.id, cc: "", ccSuggest: d?.ccSuggest ?? [], clientKey: i.client?.id ? `c${i.client.id}` : `p${i.party.trim().toLowerCase()}`, party: i.client?.name ?? i.party, number: i.number ?? null, gross: i.netAmount + i.vatAmount, credit: i.kind === "credit", to: d?.to ?? "", sentAt: d?.sentAt ?? null, state: "ready" as const };
    })).then(r => {
      // One email per client and address, worked out once; change the address in the box and they all follow
      const addr = (to: string) => to.split(/[,;]/).map(x => x.trim().toLowerCase()).filter(Boolean).sort().join(",");
      if (live) setRows(r.map(x => ({ ...x, group: x.to.trim() ? `${x.clientKey}|${addr(x.to)}` : `solo${x.id}` })));
    });
    return () => { live = false; };
  }, [invoices]);

  const set = (id: number, x: Partial<Row>) => setRows(rs => rs?.map(r => (r.id === id ? { ...r, ...x } : r)) ?? null);

  const setGroup = (g: string, x: Partial<Row>) => setRows(rs => rs?.map(r => (r.group === g ? { ...r, ...x } : r)) ?? null);
  const groupKey = (r: Row) => r.group;
  // The emails, in the order their first invoice appears
  const emails: Row[][] = [];
  for (const r of rows ?? []) { const e = emails.find(g => g[0].group === r.group); if (e) e.push(r); else emails.push([r]); }
  async function sendAll() {
    if (!rows) return;
    setRunning(true);
    let failed = 0, sentEmails = 0, sentInvoices = 0;
    const sentTo: string[] = [];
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
        sentEmails++; sentInvoices += ids.length; sentTo.push(group[0].to);
      } catch (e) {
        failed++;
        for (const id of ids) set(id, { state: "failed", error: e instanceof Error ? e.message : "It didn't send" });
      }
    }
    setRunning(false);
    onDone();
    if (!failed && sentEmails) setAllSent({ emails: sentEmails, invoices: sentInvoices, to: sentTo });
  }

  const ready = rows?.filter(r => r.state !== "sent" && r.to.trim()).length ?? 0;
  const readyEmails = emails.filter(g => g.some(r => r.state !== "sent" && r.to.trim())).length;
  const noEmail = rows?.filter(r => !r.to.trim()).length ?? 0;
  const finished = !!rows && !running && rows.some(r => r.state === "sent" || r.state === "failed");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Send invoices">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border p-4 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        {allSent ? (
          <div className="py-10 flex flex-col items-center text-center gap-3" role="status" aria-live="polite">
            <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ backgroundColor: "rgba(16,185,129,0.15)" }}>
              <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#10b981" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
            <p className="text-2xl font-semibold text-white">Sent</p>
            <p className="text-sm" style={muted}>
              {allSent.invoices} invoice{allSent.invoices === 1 ? "" : "s"} in {allSent.emails} email{allSent.emails === 1 ? "" : "s"}
              {allSent.to.length === 1 ? <> to {allSent.to[0]}</> : null}
            </p>
            <button type="button" onClick={onClose} className="mt-2 px-3 py-1.5 rounded text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Close</button>
          </div>
        ) : <>
        <h2 className="text-lg font-semibold text-white">Send {invoices.length} invoice{invoices.length === 1 ? "" : "s"}{rows ? ` in ${emails.length} email${emails.length === 1 ? "" : "s"}` : ""}</h2>
        <p className="text-sm" style={muted}>
          Each box below is one email. A client&apos;s invoices to the same address go together, with every PDF, any crew expenses sheets and the Finance signature{from ? `, from ${from}` : ""}. Drafts get the next number first.
          {noEmail > 0 && <span style={{ color: "#fbbf24" }}> {noEmail} ha{noEmail === 1 ? "s" : "ve"} no email address and won&apos;t be sent unless you add one.</span>}
        </p>
        {!rows ? <p className="text-sm" style={muted}>Loading…</p> : (
          <ul className="space-y-3">
            {emails.map((g, gi) => {
              const r = g[0], done = g.every(x => x.state === "sent"), locked = running || done;
              const total = g.reduce((t, x) => t + (x.credit ? -Math.abs(x.gross) : x.gross), 0);
              const state = g.some(x => x.state === "sending") ? "Sending…" : done ? "Sent" : g.some(x => x.state === "failed") ? "Didn't send" : "";
              return (
                <li key={r.group} className="rounded border p-3 space-y-2" style={{ borderColor: done ? "#10b981" : g.some(x => x.state === "failed") ? "#f87171" : "var(--psg-card-border)", backgroundColor: done ? "rgba(16,185,129,0.08)" : undefined }}>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-white">Email {gi + 1}{emails.length > 1 ? ` of ${emails.length}` : ""} · {r.party}</span>
                    <span style={muted}>{g.length === 1 ? "1 invoice" : `${g.length} invoices attached`}{g.length > 1 ? ` · ${fmtMoney(total)} in all` : ""}</span>
                    <span className="ml-auto text-sm font-semibold" style={{ color: state === "Sent" ? "#10b981" : state === "Didn't send" ? "#f87171" : "var(--psg-muted)" }}>{state === "Sent" ? "✓ Sent" : state}</span>
                  </div>
                  <ul className="text-sm space-y-0.5">
                    {g.map(x => (
                      <li key={x.id} className="flex flex-wrap items-center gap-2" style={muted}>
                        <span className="text-white">{x.credit ? "Credit note" : "Invoice"} {x.number ?? "(draft, numbered when sent)"}</span>
                        <span>{fmtMoney(x.gross)}{x.sentAt ? ` · sent before on ${fmtDate(x.sentAt)}` : ""}</span>
                        {x.state === "failed" && x.error && <span className="text-red-400 text-xs">{x.error}</span>}
                        {g.length > 1 && !locked && <button type="button" className="ml-auto text-xs underline" style={muted} onClick={() => set(x.id, { group: `solo${x.id}` })}>Send on its own</button>}
                      </li>
                    ))}
                  </ul>
                  <label className="block text-xs" style={muted} htmlFor={`bulk-to-${r.id}`}>To</label>
                  <input id={`bulk-to-${r.id}`} className={inp} style={inpStyle} value={r.to} disabled={locked} onChange={e => setGroup(r.group, { to: e.target.value })} placeholder="accounts@client.co.uk" />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`bulk-cc-${r.id}`}>CC for email {gi + 1}</label>
                    <input id={`bulk-cc-${r.id}`} className={inp} style={{ ...inpStyle, flex: "1 1 14rem" }} value={r.cc} disabled={locked} onChange={e => setGroup(r.group, { cc: e.target.value })} placeholder="CC (optional)" />
                    {[...new Map(g.flatMap(x => x.ccSuggest).map(p => [p.email.toLowerCase(), p])).values()].filter(p => !r.cc.toLowerCase().includes(p.email.toLowerCase())).map(p => (
                      <button key={p.email} type="button" disabled={locked} className="text-xs underline" style={{ color: "var(--psg-blue-light, #93c5fd)" }} onClick={() => setGroup(r.group, { cc: [r.cc.trim(), p.email].filter(Boolean).join(", ") })}>+ CC {p.name} (PM)</button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={running} className="px-3 py-1.5 rounded text-sm border disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{finished ? "Close" : "Cancel"}</button>
          {!finished || ready > 0 ? (
            <button type="button" onClick={sendAll} disabled={running || !ready} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
              {running ? "Sending…" : readyEmails === ready ? `Send ${ready} email${ready === 1 ? "" : "s"}` : `Send ${readyEmails} email${readyEmails === 1 ? "" : "s"} (${ready} invoices)`}
            </button>
          ) : null}
        </div>
        </>}
      </div>
    </div>
  );
}
