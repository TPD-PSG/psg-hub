"use client";

// Storage, stage 6 (10 Dec 2026): a client's storage invoices (deposits and monthly runs) once Finance
// has issued them, with where each stands and its PDF.
import { useState } from "react";
import { downloadInvoicePDF } from "@/lib/salesInvoicePdf";

export type ClientInvoice = { id: number; number: string; issueDate: string | null; dueDate: string | null; total: number; what: string; state: "paid" | "due" | "overdue" };

const box: React.CSSProperties = { border: "1px solid var(--tws-line)", background: "var(--tws-card)", borderRadius: 8, padding: 16, display: "flex", flexDirection: "column", gap: 6 };
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const STATE = { paid: { text: "Paid", color: "#2E8B57" }, due: { text: "To pay", color: "var(--tws-ink)" }, overdue: { text: "Overdue", color: "#C0392B" } };

export default function MyInvoices({ invoices }: { invoices: ClientInvoice[] }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!invoices.length) return null;
  async function pdf(i: ClientInvoice) {
    setBusy(i.id); setErr(null);
    try { await downloadInvoicePDF(i.id, `/api/my-storage/invoices/${i.id}`); }
    catch { setErr("That invoice couldn't be downloaded. Try again."); }
    finally { setBusy(null); }
  }
  return (
    <section style={box} aria-label="Your storage invoices">
      <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 800 }}>Invoices</h2>
      {invoices.map(i => (
        <div key={i.id} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", padding: "8px 0", borderTop: "1px solid var(--tws-line)" }}>
          <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: "1 1 220px" }}>
            <strong>{i.number} · {i.what}</strong>
            <span style={{ fontSize: 12, color: "var(--tws-muted)" }}>{i.issueDate ? `Issued ${day(i.issueDate)}` : ""}{i.dueDate && i.state !== "paid" ? ` · due ${day(i.dueDate)}` : ""}</span>
          </span>
          <strong style={{ whiteSpace: "nowrap" }}>{money(i.total)}</strong>
          <span style={{ fontSize: 13, fontWeight: 700, color: STATE[i.state].color, minWidth: 56 }}>{STATE[i.state].text}</span>
          <button type="button" disabled={busy === i.id} onClick={() => void pdf(i)} style={{ border: "1px solid var(--tws-accent-ink)", color: "var(--tws-accent-ink)", background: "none", padding: "6px 10px", fontWeight: 700, fontFamily: "inherit", cursor: "pointer", opacity: busy === i.id ? 0.5 : 1 }}>{busy === i.id ? "…" : "↓ PDF"}</button>
        </div>
      ))}
      {err && <p role="alert" style={{ margin: 0, color: "#C0392B", fontSize: 13 }}>{err}</p>}
      <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--tws-muted)" }}>Amounts include VAT. Storage is billed monthly in advance once your deposit weeks are used.</p>
    </section>
  );
}
