"use client";

// Storage, stage 2 (9 Dec 2026): a storage quote as the client sees it, by its link or in their login:
// the spaces, the money and dates, the storage terms, the PDF, and accepting it. Uses the client
// pages' --tws-* colours, so it sits in PSG's look on either.
import { useState } from "react";
import { isKind, KINDS } from "@/lib/storageCore";
import { gbp, quoteLines, quoteMoney, STATUS_LABEL, type QuoteData } from "@/lib/storageBookingCore";
import { downloadStorageQuotePDF } from "@/lib/storageQuotePdf";

const box: React.CSSProperties = { background: "var(--tws-card)", border: "1px solid var(--tws-line)", padding: 20, display: "flex", flexDirection: "column", gap: 10 };
const mut = { color: "var(--tws-muted)" };
const field: React.CSSProperties = { background: "var(--tws-field, #fff)", border: "1px solid var(--tws-line)", padding: "10px 12px", fontSize: 15, color: "var(--tws-ink)", fontFamily: "inherit", width: "100%", boxSizing: "border-box" };

export default function StorageQuoteCard({ quote, askName, onAccept }: { quote: QuoteData; askName: boolean; onAccept: (b: { name?: string; agree: boolean }) => Promise<string | null> }) {
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const m = quoteMoney(quote);
  const accept = async () => {
    setBusy(true); setErr(null);
    try { setErr(await onAccept({ name: askName ? name : undefined, agree })); } finally { setBusy(false); }
  };
  return (
    <article style={box} aria-label={`Storage quote ${quote.number}`}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Storage quote {quote.number}</h2>
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--tws-accent-ink)" }}>{quote.status === "quote" ? (quote.acceptedAt ? "Accepted: we'll confirm it" : "Waiting for you") : STATUS_LABEL[quote.status]}</span>
      </div>
      {quote.client && <span style={mut}>For {quote.client}{quote.forWhat ? ` · ${quote.forWhat}` : ""}</span>}
      <div>
        {quote.spaces.map(s => (
          <Line key={s.code} a={`${s.code} · ${isKind(s.kind) ? KINDS[s.kind].label : s.kind}${s.top ? " (top of a stack: for lighter, boxed items)" : ""}`} b={`${gbp(s.weeklyRate)} a week`} />
        ))}
        {m.discount > 0 && <Line a={`Long-term discount ${quote.discountPct}%`} b={`−${gbp(m.discount)} a week`} />}
        {quoteLines(quote, m).map(([a, b]) => <Line key={a} a={a} b={b} />)}
      </div>
      <p style={{ margin: 0, fontSize: 13, ...mut }}>Prices are plus VAT. Please insure your own items while they&apos;re with us.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" onClick={() => void downloadStorageQuotePDF(quote)} style={{ border: "1px solid var(--tws-accent-ink)", color: "var(--tws-accent-ink)", background: "none", padding: "9px 14px", fontWeight: 700, fontFamily: "inherit", cursor: "pointer" }}>↓ Quote PDF</button>
        <button type="button" onClick={() => setShowTerms(s => !s)} aria-expanded={showTerms} style={{ border: "1px solid var(--tws-line)", color: "var(--tws-ink)", background: "none", padding: "9px 14px", fontWeight: 700, fontFamily: "inherit", cursor: "pointer" }}>{showTerms ? "Hide" : "Read"} the storage terms</button>
      </div>
      {showTerms && <div style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap", borderTop: "1px solid var(--tws-line)", paddingTop: 10, ...mut }}>{quote.terms}</div>}
      {quote.acceptedAt && <p role="status" style={{ margin: 0, fontWeight: 700, color: "#7FE0A8" }}>Accepted by {quote.acceptedBy}. Thank you: we&apos;ll confirm the booking and send the deposit invoice.</p>}
      {quote.canAccept && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid var(--tws-line)", paddingTop: 12 }}>
          {askName && <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13, ...mut }}>Your name<input value={name} onChange={e => setName(e.target.value)} maxLength={120} style={field} autoComplete="name" /></label>}
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
            <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1 }} />
            <span>I accept this quote and agree to the storage terms, including the minimum term and paying the deposit before the start date.</span>
          </label>
          {err && <p role="alert" style={{ margin: 0, color: "var(--tws-bad-ink)" }}>{err}</p>}
          <button type="button" disabled={busy || !agree || (askName && !name.trim())} onClick={() => void accept()} style={{ alignSelf: "flex-start", background: "var(--tws-accent-ink)", color: "var(--tws-accent-on)", border: 0, padding: "11px 18px", fontWeight: 800, fontFamily: "inherit", cursor: "pointer", opacity: busy || !agree || (askName && !name.trim()) ? 0.5 : 1 }}>Accept the quote</button>
        </div>
      )}
    </article>
  );
}

function Line({ a, b }: { a: string; b: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, borderTop: "1px solid var(--tws-line)", padding: "8px 0", fontSize: 14 }}>
      <span style={mut}>{a}</span><strong style={{ textAlign: "right" }}>{b}</strong>
    </div>
  );
}
