"use client";

// The client's hire price (as last sent), with Accept: their name and a tick for the hire terms.
import { useState } from "react";
import type { LinkQuote } from "@/lib/rentalWebQuotes";

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string | Date) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const card: React.CSSProperties = { background: "var(--tws-card)", border: "1px solid var(--tws-line)", padding: 20, display: "flex", flexDirection: "column", gap: 12 };
const th: React.CSSProperties = { textAlign: "left", fontSize: 12, padding: "6px 8px", borderBottom: "1px solid var(--tws-line)", color: "var(--tws-muted)" };
const td: React.CSSProperties = { padding: "8px", borderBottom: "1px solid var(--tws-line)", fontSize: 14, verticalAlign: "top" };

export default function HireQuoteView({ token, initial }: { token: string; initial: LinkQuote }) {
  const [q, setQ] = useState(initial);
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<null | boolean>(null); // confirmed straight away?

  async function accept(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    const res = await fetch(`/api/hire-quote/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, agree }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) { setErr(j.error ?? "That didn't go through. Try again."); return; }
    setQ(j.quote); setDone(!!j.confirmed);
  }

  return (
    <>
      <section style={card}>
        <h1 style={{ margin: 0, fontSize: 24 }}>Your hire price: {q.number}</h1>
        <p style={{ margin: 0 }}><strong>{q.title}</strong>{q.clientName ? ` · ${q.clientName}` : ""}</p>
        <p style={{ margin: 0 }}>{day(q.outDate)} to {day(q.returnDate)} · {q.days} day{q.days === 1 ? "" : "s"}{q.delivery === "delivery" ? ` · we deliver${q.deliveryTo ? ` to ${q.deliveryTo}` : ""}` : q.delivery === "collection" ? " · you collect" : ""}</p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Kit and charges</th><th style={{ ...th, textAlign: "right" }}>Qty</th><th style={{ ...th, textAlign: "right" }}>Each</th><th style={{ ...th, textAlign: "right" }}>Amount</th></tr></thead>
            <tbody>
              {q.lines.map((l, i) => <tr key={`l${i}`}><td style={td}>{l.name}{l.note ? <div style={{ fontSize: 12, color: "var(--tws-muted)" }}>{l.note}</div> : null}</td><td style={{ ...td, textAlign: "right" }}>{l.quantity}</td><td style={{ ...td, textAlign: "right" }}>{gbp(l.each)}</td><td style={{ ...td, textAlign: "right" }}>{gbp(l.amount)}</td></tr>)}
              {q.charges.map((c, i) => <tr key={`c${i}`}><td style={td}>{c.description}</td><td style={{ ...td, textAlign: "right" }}>{c.quantity}</td><td style={{ ...td, textAlign: "right" }}>{gbp(c.unitPrice)}</td><td style={{ ...td, textAlign: "right" }}>{gbp(c.amount)}</td></tr>)}
            </tbody>
          </table>
        </div>
        {q.totals && (
          <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 16px", justifySelf: "end", alignSelf: "flex-end", minWidth: 240 }}>
            {!!q.totals.deal && <><dt>Deal price</dt><dd style={{ margin: 0, textAlign: "right" }}>{gbp(q.totals.deal)}</dd></>}
            <dt>Total ex VAT</dt><dd style={{ margin: 0, textAlign: "right" }}>{gbp(q.totals.net)}</dd>
            <dt>VAT</dt><dd style={{ margin: 0, textAlign: "right" }}>{gbp(q.totals.vat)}</dd>
            <dt style={{ fontWeight: 700 }}>Total</dt><dd style={{ margin: 0, textAlign: "right", fontWeight: 700 }}>{gbp(q.totals.gross)}</dd>
          </dl>
        )}
        {q.validUntil && <p style={{ margin: 0, fontSize: 13, color: "var(--tws-muted)" }}>This price is good until {day(q.validUntil)}.{q.paymentTerms ? ` Payment: ${q.paymentTerms}.` : ""}</p>}
      </section>

      {q.terms && (
        <details style={card}><summary style={{ cursor: "pointer", fontWeight: 700 }}>Hire terms</summary><p style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 13 }}>{q.terms}</p></details>
      )}

      <section style={card} aria-live="polite">
        {q.acceptedAt ? (
          <>
            <h2 style={{ margin: 0, fontSize: 20 }}>{done === false ? "Thank you: accepted" : q.status === "confirmed" ? "Accepted: your kit is booked" : "Accepted"}</h2>
            <p style={{ margin: 0 }}>Accepted by {q.acceptedBy?.replace(/ \(by the quote link\)$/, "")} on {day(q.acceptedAt)}.{" "}
              {q.status === "confirmed" ? "The kit is booked for your dates. We'll be in touch about collection or delivery." : "Some of the kit needs sorting for your dates: we'll be in touch shortly to confirm."}</p>
          </>
        ) : q.canAccept ? (
          <form onSubmit={accept} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Accept this price</h2>
            <label htmlFor="hq-name" style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>Your name
              <input id="hq-name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} maxLength={120} required style={{ padding: "10px 12px", border: "1px solid var(--tws-line)", font: "inherit", background: "#fff", color: "#111" }} /></label>
            <label htmlFor="hq-agree" style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}><input id="hq-agree" type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 3 }} /> I agree to the hire terms{q.terms ? " above" : ""}.</label>
            {err && <p role="alert" style={{ margin: 0, color: "var(--tws-bad-ink)" }}>{err}</p>}
            <button type="submit" disabled={busy || !name.trim() || !agree} style={{ alignSelf: "flex-start", background: "#000c3b", color: "#fff", border: 0, padding: "12px 20px", fontWeight: 700, cursor: "pointer" }}>{busy ? "Accepting…" : "Accept and book"}</button>
            <p style={{ margin: 0, fontSize: 12, color: "var(--tws-muted)" }}>Accepting books the kit for your dates if it&apos;s still free; if anything isn&apos;t, we&apos;ll be in touch.</p>
          </form>
        ) : (
          <p style={{ margin: 0 }}>{q.status === "quote" ? "This price can't be accepted now (it may have run out). Reply to the email it came in for an up-to-date one." : "This hire is confirmed."}</p>
        )}
      </section>
    </>
  );
}
