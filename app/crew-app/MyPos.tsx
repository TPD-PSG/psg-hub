"use client";

// Crew app (stage 4b part 4, 7 Dec 2026), on Earnings for freelancers: their purchase orders (one per
// job, raised when they're confirmed) and the invoices they've sent against each, with where each
// invoice is (sent, approved, queried, paid). Send an invoice: number, date, amounts and the file.
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "./CrewAppShell";
import { londonToday } from "@/lib/today";

type Inv = { id: number; reference: string | null; net: number; vat: number; sent: string; state: string };
type Po = { id: number; number: string; job: string; company: string | null; cancelled: boolean; total: number; invoiced: number; left: number; lines: { description: string; quantity: number; unitCost: number }[]; invoices: Inv[] };

const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STATE: Record<string, [string, string]> = { sent: ["Sent", "#5f626a"], approved: ["Approved", "#065f46"], queried: ["Queried: the office will be in touch", "#b45309"], paid: ["Paid", "#065f46"] };
const input = { minHeight: 44, borderRadius: 8, border: "1px solid #c9cdd4", padding: "0 10px", fontSize: 16, width: "100%", boxSizing: "border-box" } as React.CSSProperties;

export default function MyPos() {
  const [pos, setPos] = useState<Po[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = useCallback(() => { fetch("/api/crew-app/pos").then(r => (r.ok ? r.json() : { pos: [] })).then(j => setPos(j.pos ?? [])).catch(() => setPos([])); }, []);
  useEffect(load, [load]);
  if (!pos || !pos.length) return null;
  return (
    <section aria-label="Your purchase orders" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <p style={crewUi.label}>Your purchase orders</p>
      <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>Put the PO number on your invoice and send it here. Please only invoice once the work&apos;s done.</p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {pos.map(p => (
          <li key={p.id} style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 6, opacity: p.cancelled ? 0.6 : 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontWeight: 700 }}>{p.number} · {p.job}</span>
              <span style={{ fontWeight: 700 }}>{money(p.total)}</span>
            </div>
            <span style={{ fontSize: 13, ...crewUi.muted }}>{p.cancelled ? "Cancelled" : `${p.lines.length} day${p.lines.length === 1 ? "" : "s"}${p.company ? ` · invoice ${p.company}` : ""}${p.invoiced ? ` · ${money(p.left)} left to invoice` : ""}`}</span>
            <details>
              <summary style={{ cursor: "pointer", fontSize: 14, color: crewUi.navy }}>The days on it</summary>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 14 }}>{p.lines.map((l, i) => <li key={i}>{l.description}: {money(l.quantity * l.unitCost)}</li>)}</ul>
            </details>
            {p.invoices.map(i => (
              <p key={i.id} style={{ margin: 0, fontSize: 14 }}>Your invoice {i.reference}: {money(i.net + i.vat)} · <span style={{ color: STATE[i.state]?.[1], fontWeight: 600 }}>{STATE[i.state]?.[0] ?? i.state}</span></p>
            ))}
            {!p.cancelled && p.left > 0.5 && (open === p.id
              ? <SendInvoice po={p} onDone={() => { setOpen(null); load(); }} onCancel={() => setOpen(null)} />
              : <button type="button" onClick={() => setOpen(p.id)} style={{ alignSelf: "flex-start", minHeight: 44, padding: "0 16px", borderRadius: 8, border: "none", background: crewUi.navy, color: "#fff", fontWeight: 700, cursor: "pointer" }}>Send your invoice</button>)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function SendInvoice({ po, onDone, onCancel }: { po: Po; onDone: () => void; onCancel: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr(null);
    const fd = new FormData(e.currentTarget);
    fd.set("poId", String(po.id));
    try {
      const r = await fetch("/api/crew-app/pos", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "That didn't send. Try again."); return; }
      if (j.check && !j.check.ok) { setWarn(`Sent. It's ${money(j.check.over)} more than is left on ${po.number}, so the office will check it with you.`); setTimeout(onDone, 4000); return; }
      onDone();
    } catch { setErr("Couldn't reach the Hub. Check your connection."); }
    finally { setBusy(false); }
  }
  const today = londonToday();
  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid #dfe2e7", paddingTop: 10 }}>
      <label style={{ fontSize: 14 }}>Your invoice number<input name="reference" required maxLength={60} style={input} /></label>
      <label style={{ fontSize: 14 }}>Invoice date<input name="issueDate" type="date" required defaultValue={today} style={input} /></label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <label style={{ fontSize: 14 }}>Amount before VAT<input name="net" inputMode="decimal" required placeholder={po.left.toFixed(2)} style={input} /></label>
        <label style={{ fontSize: 14 }}>VAT (if any)<input name="vat" inputMode="decimal" placeholder="0.00" style={input} /></label>
      </div>
      <label style={{ fontSize: 14 }}>Your invoice (PDF or photo)<input name="file" type="file" required accept="application/pdf,image/*" style={{ ...input, padding: 8 }} /></label>
      {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
      {warn && <p role="status" style={{ margin: 0, color: "#b45309" }}>{warn}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" disabled={busy} style={{ minHeight: 44, padding: "0 16px", borderRadius: 8, border: "none", background: crewUi.navy, color: "#fff", fontWeight: 700, cursor: "pointer" }}>{busy ? "Sending…" : `Send against ${po.number}`}</button>
        <button type="button" onClick={onCancel} style={{ minHeight: 44, padding: "0 12px", borderRadius: 8, border: "1px solid #c9cdd4", background: "#fff", cursor: "pointer" }}>Cancel</button>
      </div>
    </form>
  );
}
