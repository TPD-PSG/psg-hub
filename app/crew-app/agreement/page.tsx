"use client";

// Crew app (stage 4b part 2, 7 Dec 2026): the self-billing agreement. The wording, then their full
// name, VAT-registered or not (with the number), a tick, and Sign. Once signed it shows what they
// signed and when, and asks again after 12 months or when the wording changes.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "../CrewAppShell";

type Data = {
  type: string; state: string; label: string; canBill: boolean; due: string | null; wording: string | null;
  signed: { name: string; at: string; vatRegistered: boolean; vatNumber: string | null } | null;
};

const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", minHeight: 44 };

export default function AgreementPage() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", agree: false, vat: "" as "" | "yes" | "no", vatNumber: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch("/api/crew-app/agreement").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load the agreement"); }).catch(() => setErr("Couldn't reach the Hub."));
  }, []);
  useEffect(load, [load]);

  async function sign(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!f.vat) return setErr("Say whether you're VAT-registered");
    setBusy(true);
    try {
      const r = await fetch("/api/crew-app/agreement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, agree: f.agree, vatRegistered: f.vat === "yes", vatNumber: f.vatNumber }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save. Try again.");
      else setD(j);
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  const back = <Link href="/crew-app/earnings" style={{ color: crewUi.navy, fontWeight: 600, fontSize: 15 }}>← Earnings</Link>;
  if (!d) return <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{back}<p style={err ? { color: "#b91c1c" } : crewUi.muted}>{err ?? "Loading…"}</p></div>;
  if (d.type !== "crew") return <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{back}<p style={{ ...crewUi.card, margin: 0 }}>You invoice us yourself, so there&apos;s no self-billing agreement to sign.</p></div>;
  const needsSign = d.state !== "signed" && d.state !== "no_wording";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {back}
      <h1 style={{ fontSize: 24, margin: 0 }}>Self-billing agreement</h1>
      <p style={{ margin: 0, color: "#3f434a" }}>We make your invoices for you after each pay run, so you don&apos;t have to. The law needs us both to agree to that in writing: this is that agreement.</p>
      {d.state === "no_wording" ? (
        <p style={{ ...crewUi.card, margin: 0, ...crewUi.muted }}>The agreement isn&apos;t ready yet. We&apos;ll let you know when it is.</p>
      ) : (
        <>
          {d.signed && (
            <p style={{ ...crewUi.card, margin: 0, background: d.state === "signed" ? "#ecfdf5" : "#fef3c7", borderColor: d.state === "signed" ? "#a7f3d0" : "#fde68a" }}>
              {d.state === "signed" ? "Signed" : d.state === "new_wording" ? "The agreement has changed since you signed" : "Due for renewal"}: you signed as {d.signed.name} on {day(d.signed.at)}{d.signed.vatRegistered ? `, VAT number ${d.signed.vatNumber}` : ", not VAT-registered"}.
              {d.due && d.state !== "new_wording" ? ` It runs until ${day(d.due)}.` : ""}
              {needsSign ? " Please read it and sign again." : ""}
            </p>
          )}
          <section aria-label="The agreement" style={{ ...crewUi.card, whiteSpace: "pre-wrap", fontSize: 15, lineHeight: 1.5, maxHeight: needsSign ? 420 : undefined, overflowY: "auto" }}>{d.wording}</section>
          {needsSign && (
            <form onSubmit={sign} aria-label="Sign the agreement" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 12 }}>
              <fieldset style={{ border: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <legend style={{ fontSize: 14, color: "#3f434a", marginBottom: 4 }}>Are you VAT-registered?</legend>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 16 }}><input type="radio" name="vat" checked={f.vat === "no"} onChange={() => setF(x => ({ ...x, vat: "no" }))} style={{ width: 22, height: 22 }} /> No</label>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 16 }}><input type="radio" name="vat" checked={f.vat === "yes"} onChange={() => setF(x => ({ ...x, vat: "yes" }))} style={{ width: 22, height: 22 }} /> Yes</label>
              </fieldset>
              {f.vat === "yes" && <label style={{ fontSize: 14, color: "#3f434a" }}>Your VAT number<input value={f.vatNumber} onChange={e => setF(x => ({ ...x, vatNumber: e.target.value }))} placeholder="GB123456789" autoComplete="off" style={input} /></label>}
              <label style={{ fontSize: 14, color: "#3f434a" }}>Your full name<input value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} autoComplete="name" style={input} /></label>
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15 }}><input type="checkbox" checked={f.agree} onChange={e => setF(x => ({ ...x, agree: e.target.checked }))} style={{ width: 22, height: 22, flexShrink: 0 }} /> I&apos;ve read the agreement and I agree to it.</label>
              {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
              <button disabled={busy} style={{ minHeight: 48, borderRadius: 8, border: "none", background: "#15803d", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy ? "Signing…" : "Sign"}</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
