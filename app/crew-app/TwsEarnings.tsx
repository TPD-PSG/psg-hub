"use client";

// Replacing TeamTrack, TWS stage part d (7 Dec 2026): TWS earnings in the crew app, in TWS colours and
// kept apart from PSG's. Each workshop booking: the weeks they took, days the build lead has confirmed,
// the TWS PO, and "Make invoice" from the confirmed days not yet invoiced (invoices go to TWS).
import { useState } from "react";
import { tws, twsCard, twsBadge } from "./WorkshopJobs";

export type TwsPay = {
  id: number; company: "TWS"; job: string; basis: "day" | "week"; rates: { dayRate: number | null; weekRate: number | null };
  po: { number: string; total: number } | null;
  weeks: { monday: string; label: string; booked: number; worked: number | null; confirmedBy: string | null; state: "waiting" | "confirmed" | "invoiced" }[];
  ready: { weeks: number; lines: { description: string; quantity: number; unitCost: number }[]; net: number; problem: string | null };
  invoices: { id: number; reference: string | null; net: number; vat: number; sent: string; state: string }[];
};
const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const lbl: React.CSSProperties = { fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: tws.timberInk, margin: 0, fontWeight: 700 };

export default function TwsEarnings({ bookings, onChange }: { bookings: TwsPay[]; onChange: (b: TwsPay[]) => void }) {
  const [making, setMaking] = useState<number | null>(null);
  const [ref, setRef] = useState("");
  const [vat, setVat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  async function make(b: TwsPay) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(`/api/crew-app/tws-pay/${b.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference: ref, vat }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return setMsg({ text: x.error ?? "That didn't send. Try again.", bad: true });
      onChange(x.bookings); setMaking(null); setRef(""); setVat(false);
      setMsg({ text: `Invoice ${ref} sent to TWS: ${money(x.made.net + x.made.vat)}${x.made.over > 0 ? `. It's ${money(x.made.over)} more than is left on the PO, so the workshop will check it` : ""}.` });
    } catch { setMsg({ text: "Couldn't reach the Hub. Check your connection and try again.", bad: true }); }
    finally { setBusy(false); }
  }

  if (!bookings.length) return <p style={{ ...twsCard, margin: 0, color: tws.muted }}>No TWS work yet.</p>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {msg && <p role={msg.bad ? "alert" : "status"} style={{ margin: 0, color: msg.bad ? "#b91c1c" : "#15803d", fontWeight: 600 }}>{msg.text}</p>}
      {bookings.map(b => (
        <section key={b.id} style={twsCard} aria-label={b.job}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontWeight: 700 }}>{b.job}</p>
              <p style={{ margin: 0, fontSize: 14, color: tws.muted }}>{b.basis === "week" ? `Week rate ${b.rates.weekRate != null ? money(b.rates.weekRate) : "not set"} per full week` : `Day rate ${b.rates.dayRate != null ? money(b.rates.dayRate) : "not set"}`}{b.po ? ` · PO ${b.po.number} (${money(b.po.total)})` : " · no PO yet"}</p>
            </div>
            <span style={twsBadge}>TWS</span>
          </div>
          <div>
            <p style={lbl}>Your weeks</p>
            {b.weeks.map(w => (
              <p key={w.monday} style={{ margin: "2px 0", fontSize: 14 }}>{w.label}: {w.worked != null ? `${w.worked} of ${w.booked} days` : `${w.booked} days booked`} · <span style={{ color: w.state === "waiting" ? tws.muted : w.state === "invoiced" ? tws.ink : "#15803d" }}>{w.state === "waiting" ? "waiting for the build lead to confirm" : w.state === "invoiced" ? "invoiced" : `confirmed${w.confirmedBy ? ` by ${w.confirmedBy}` : ""}`}</span></p>
            ))}
          </div>
          {b.ready.weeks > 0 && (
            b.ready.problem ? <p style={{ margin: 0, color: "#b45309", fontSize: 14 }}>{b.ready.problem.replace("add it on their Staff profile", "ask the workshop")}</p> : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, background: tws.wash, padding: 12, borderRadius: 8 }}>
                <p style={{ margin: 0, fontWeight: 700 }}>Ready to invoice: {money(b.ready.net)} + VAT if you charge it</p>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>{b.ready.lines.map(l => <li key={l.description}>{l.description}: {l.quantity} × {money(l.unitCost)}</li>)}</ul>
                {!b.po ? <p style={{ margin: 0, fontSize: 14, color: "#b45309" }}>There&apos;s no TWS purchase order yet: ask the workshop.</p> : making !== b.id ? (
                  <button type="button" onClick={() => { setMaking(b.id); setMsg(null); }} style={{ minHeight: 48, borderRadius: 8, border: "none", background: tws.steel, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>Make invoice</button>
                ) : (
                  <form onSubmit={e => { e.preventDefault(); make(b); }} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <label style={{ fontSize: 14 }}>Your invoice number
                      <input value={ref} onChange={e => setRef(e.target.value)} maxLength={40} required style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 4, padding: 10, borderRadius: 8, border: `1px solid ${tws.line}`, font: "inherit" }} />
                    </label>
                    <label style={{ fontSize: 14, display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={vat} onChange={e => setVat(e.target.checked)} style={{ width: 20, height: 20 }} />I&apos;m VAT registered: add VAT at 20%</label>
                    <p style={{ margin: 0, fontSize: 13, color: tws.muted }}>It goes to TWS (not PSG) against {b.po.number}, for the workshop to approve; then Finance pays it.</p>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="submit" disabled={busy} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: tws.steel, color: "#fff", fontWeight: 700, fontSize: 16 }}>{busy ? "Sending…" : `Send ${money(b.ready.net * (vat ? 1.2 : 1))}`}</button>
                      <button type="button" disabled={busy} onClick={() => setMaking(null)} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: `1px solid ${tws.line}`, background: "#fff", fontWeight: 700, fontSize: 16 }}>Back</button>
                    </div>
                  </form>
                )}
              </div>
            )
          )}
          {b.invoices.length > 0 && (
            <div>
              <p style={lbl}>Your invoices to TWS</p>
              {b.invoices.map(i => <p key={i.id} style={{ margin: "2px 0", fontSize: 14 }}>{i.reference}: {money(i.net + i.vat)} · {i.state === "sent back" ? <span style={{ color: "#b91c1c" }}>sent back: check your messages</span> : i.state}</p>)}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
