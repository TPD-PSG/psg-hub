"use client";

// Crew app, Me › Bank details (8 Dec 2026): the account we pay them into (name, sort code, last 4 digits
// only) and changing it. Finance is told about every change and rings them to check before paying.
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "../CrewAppShell";

type Bank = { accountName: string; sortCode: string; masked: string; receiverType: string; changedAt: string } | null;

const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", minHeight: 44 };
const lbl: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: "#3f434a" };
const BLANK = { accountName: "", sortCode: "", accountNumber: "", receiverType: "PERSON" };

export default function MyBank() {
  const [bank, setBank] = useState<Bank | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const load = useCallback(() => {
    fetch("/api/crew-app/me/bank").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setBank(j.bank); else setErr(j.error ?? "Couldn't load your bank details"); }).catch(() => setErr("Couldn't reach the Hub."));
  }, []);
  useEffect(load, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setBusy(true); setSaved(false);
    try {
      const r = await fetch("/api/crew-app/me/bank", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save. Try again.");
      else { setBank(j.bank); setEditing(false); setF(BLANK); setSaved(true); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));

  return (
    <section aria-label="Bank details" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={crewUi.label}>Bank details</p>
      {bank === undefined ? <p style={{ margin: 0, ...crewUi.muted }}>{err ?? "Loading…"}</p> : (
        <>
          {bank ? (
            <div>
              <p style={{ margin: 0, fontWeight: 600 }}>{bank.accountName}</p>
              <p style={{ margin: 0, ...crewUi.muted }}>{bank.sortCode} · {bank.masked}</p>
            </div>
          ) : <p style={{ margin: 0, ...crewUi.muted }}>We don&apos;t have your bank details yet. Add them so we can pay you.</p>}
          {saved && <p role="status" style={{ margin: 0, background: "#e8f5ec", color: "#1d5c33", borderRadius: 8, padding: 10, fontSize: 14 }}>Saved. Our Finance team will ring you to check them before paying into this account.</p>}
          {!editing ? (
            <button onClick={() => { setEditing(true); setSaved(false); }} style={{ minHeight: 44, borderRadius: 8, border: `2px solid ${crewUi.navy}`, background: "#fff", color: crewUi.navy, fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{bank ? "Change bank details" : "Add bank details"}</button>
          ) : (
            <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-label="Your bank details">
              <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>We&apos;ll never email or text asking you to change these. Finance will ring you to check before paying into a new account.</p>
              <label style={lbl}>Name on the account<input value={f.accountName} onChange={set("accountName")} maxLength={140} style={input} required autoComplete="name" /></label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 8 }}>
                <label style={lbl}>Sort code<input value={f.sortCode} onChange={set("sortCode")} inputMode="numeric" maxLength={8} placeholder="12-34-56" style={input} required autoComplete="off" /></label>
                <label style={lbl}>Account number<input value={f.accountNumber} onChange={set("accountNumber")} inputMode="numeric" maxLength={8} placeholder="8 numbers" style={input} required autoComplete="off" /></label>
              </div>
              <label style={lbl}>It&apos;s
                <select value={f.receiverType} onChange={set("receiverType")} style={input}>
                  <option value="PERSON">My own account</option>
                  <option value="BUSINESS">My company&apos;s account</option>
                </select>
              </label>
              {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
              <div style={{ display: "flex", gap: 8 }}>
                <button disabled={busy} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: crewUi.navy, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy ? "Saving…" : "Save bank details"}</button>
                <button type="button" onClick={() => { setEditing(false); setErr(null); setF(BLANK); }} style={{ minHeight: 48, borderRadius: 8, border: "1px solid #c9cdd4", background: "#fff", color: "#1a1d21", fontSize: 16, padding: "0 16px", cursor: "pointer" }}>Cancel</button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
