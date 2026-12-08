"use client";

// Crew app, Me › Insurance (8 Dec 2026): their public liability insurance, when it runs out, and adding
// the new one when it renews (details + a photo or PDF of the certificate). The office is told.
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "../CrewAppShell";

type Ins = { provider: string | null; policyNo: string | null; coverType: string | null; expiresAt: string | null; state: string; hasCopy: boolean } | null;

const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", minHeight: 44 };
const lbl: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: "#3f434a" };
const BLANK = { provider: "", policyNo: "", coverType: "", expiresAt: "" };
const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const TONE: Record<string, React.CSSProperties> = {
  expired: { background: "#fdecec", color: "#8a1c1c" },
  expiring: { background: "#fef3c7", color: "#78350f" },
  valid: { background: "#e8f5ec", color: "#1d5c33" },
};

export default function MyInsurance() {
  const [ins, setIns] = useState<Ins | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(BLANK);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const load = useCallback(() => {
    fetch("/api/crew-app/me/insurance").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setIns(j.insurance); else setErr(j.error ?? "Couldn't load your insurance"); }).catch(() => setErr("Couldn't reach the Hub."));
  }, []);
  useEffect(load, [load]);
  // A reminder's link opens the form straight away
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser, after load
    if (/[?&]x=ins/.test(window.location.search)) setAdding(true);
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setBusy(true); setSaved(false);
    try {
      const form = new FormData();
      for (const [k, v] of Object.entries(f)) form.append(k, v);
      if (file) form.append("file", file);
      const r = await fetch("/api/crew-app/me/insurance", { method: "POST", body: form });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save. Try again.");
      else { setIns(j.insurance); setAdding(false); setF(BLANK); setFile(null); setSaved(true); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  const status = ins?.expiresAt ? (ins.state === "expired" ? `Ran out ${day(ins.expiresAt)}` : `Runs out ${day(ins.expiresAt)}`) : null;

  return (
    <section aria-label="Insurance" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={crewUi.label}>Public liability insurance</p>
      {ins === undefined ? <p style={{ margin: 0, ...crewUi.muted }}>{err ?? "Loading…"}</p> : (
        <>
          {ins ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <p style={{ margin: 0, fontWeight: 600 }}>{ins.provider ?? "Insurance"}{ins.coverType ? <span style={{ fontWeight: 400, ...crewUi.muted }}> · {ins.coverType}</span> : null}</p>
              {ins.policyNo && <p style={{ margin: 0, ...crewUi.muted }}>Policy {ins.policyNo}</p>}
              {status && <p style={{ margin: 0, alignSelf: "flex-start", padding: "4px 10px", borderRadius: 999, fontSize: 14, fontWeight: 600, ...(TONE[ins.state] ?? {}) }}>{status}</p>}
            </div>
          ) : <p style={{ margin: 0, color: "#8a1c1c", fontWeight: 600 }}>We don&apos;t have your insurance yet. Add it so we can book you.</p>}
          {saved && <p role="status" style={{ margin: 0, background: "#e8f5ec", color: "#1d5c33", borderRadius: 8, padding: 10, fontSize: 14 }}>Thanks, saved. The office will check the certificate.</p>}
          {!adding ? (
            <button onClick={() => { setAdding(true); setSaved(false); }} style={{ minHeight: 44, borderRadius: 8, border: `2px solid ${crewUi.navy}`, background: "#fff", color: crewUi.navy, fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{ins ? "Add my new insurance" : "Add my insurance"}</button>
          ) : (
            <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-label="Your insurance">
              <label style={lbl}>Who it&apos;s with<input value={f.provider} onChange={set("provider")} maxLength={80} style={input} required placeholder="e.g. Hiscox" /></label>
              <label style={lbl}>Policy number<input value={f.policyNo} onChange={set("policyNo")} maxLength={60} style={input} required /></label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={lbl}>Cover<input value={f.coverType} onChange={set("coverType")} maxLength={60} style={input} required placeholder="e.g. £5 million" /></label>
                <label style={lbl}>Runs out<input type="date" value={f.expiresAt} onChange={set("expiresAt")} style={input} required /></label>
              </div>
              <label style={lbl}>Your certificate (photo or PDF)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" onChange={e => setFile(e.target.files?.[0] ?? null)} style={{ ...input, padding: 8 }} required /></label>
              {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
              <div style={{ display: "flex", gap: 8 }}>
                <button disabled={busy} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: crewUi.navy, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy ? "Saving…" : "Save insurance"}</button>
                <button type="button" onClick={() => { setAdding(false); setErr(null); setF(BLANK); setFile(null); }} style={{ minHeight: 48, borderRadius: 8, border: "1px solid #c9cdd4", background: "#fff", color: "#1a1d21", fontSize: 16, padding: "0 16px", cursor: "pointer" }}>Cancel</button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
