"use client";

// Admin › Personal data (GDPR, 14 Dec 2026). Someone asks what we hold about them, or asks us to delete it:
// look them up by email, download it all for them, or erase it. Both are written in the audit log.
import { useState } from "react";

const card = "rounded-xl border p-4";
const cardStyle = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "text-sm rounded border px-3 py-2 bg-transparent text-white";
const inpStyle = { borderColor: "rgba(255,255,255,0.2)" };
const ERASE_SAYS: Record<string, string> = { delete: "deleted", anonymise: "kept as “Removed person”", keep: "kept (so they're never emailed again)" };

type Found = { label: string; erase: "delete" | "anonymise" | "keep"; count: number; names: string[] };

export default function GdprView() {
  const [email, setEmail] = useState("");
  const [looked, setLooked] = useState<{ email: string; found: Found[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState("");
  const [result, setResult] = useState<{ done: Record<string, number>; kept: string[] } | null>(null);

  async function look(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setError(""); setResult(null); setConfirm("");
    const r = await fetch(`/api/admin/gdpr?email=${encodeURIComponent(email.trim())}`).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (!r?.ok || !j) { setLooked(null); return setError(j?.error ?? "That didn't work. Try again."); }
    setLooked(j);
  }

  async function download() {
    if (!looked) return;
    setBusy(true); setError("");
    const r = await fetch("/api/admin/gdpr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: looked.email, action: "export" }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setError("The download didn't work. Try again.");
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url; a.download = `personal-data-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url);
  }

  async function erase() {
    if (!looked || confirm !== "ERASE") return;
    setBusy(true); setError("");
    const r = await fetch("/api/admin/gdpr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: looked.email, action: "erase", confirm }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (!r?.ok || !j) return setError(j?.error ?? "That didn't work. Try again.");
    setResult(j); setLooked(null); setConfirm("");
  }

  const total = looked?.found.reduce((n, f) => n + f.count, 0) ?? 0;

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-white mb-1">Personal data</h1>
        <p className="text-sm" style={muted}>When someone asks what the Hub holds about them, or asks for it to be deleted. Look them up by email, then download it for them or erase it. You have a month to answer them. Both are written in the audit log, without their email.</p>
      </div>

      <form onSubmit={look} className={`${card} flex flex-wrap gap-2 items-center`} style={cardStyle}>
        <label htmlFor="gdpr-email" className="text-sm text-white">Their email</label>
        <input id="gdpr-email" type="email" required value={email} onChange={e => setEmail(e.target.value)} className={`${inp} flex-1 min-w-[14rem]`} style={inpStyle} placeholder="name@example.com" />
        <button type="submit" disabled={busy || !email.trim()} className="text-sm px-4 py-2 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy && !looked ? "Looking…" : "Look up"}</button>
      </form>

      {error && <p role="alert" className="text-sm" style={{ color: "#f87171" }}>{error}</p>}

      {result && (
        <div className={card} style={cardStyle} role="status">
          <p className="text-sm text-white font-medium">Erased.</p>
          <ul className="text-sm mt-1 space-y-0.5" style={muted}>
            {Object.entries(result.done).map(([k, n]) => <li key={k}>{k}: {n}</li>)}
            {result.kept.map(k => <li key={k}>Kept: {k}</li>)}
          </ul>
          <p className="text-xs mt-2" style={muted}>Invoices, payments, pay and expenses are kept for six years, as the law requires; they now show “Removed person” where the Hub had their name.</p>
        </div>
      )}

      {looked && (
        <div className={`${card} space-y-3`} style={cardStyle}>
          {total === 0 ? <p className="text-sm" style={muted}>Nothing in the Hub is matched to {looked.email}.</p> : (
            <>
              <p className="text-sm text-white">{total} record{total === 1 ? "" : "s"} matched to {looked.email}:</p>
              <table className="w-full text-sm">
                <thead><tr style={muted}><th className="text-left font-normal py-1">What</th><th className="text-left font-normal">How many</th><th className="text-left font-normal">Names on them</th><th className="text-left font-normal">If erased</th></tr></thead>
                <tbody>
                  {looked.found.map(f => (
                    <tr key={f.label} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-1.5 text-white">{f.label}</td><td>{f.count}</td><td style={muted}>{f.names.join(", ") || "—"}</td><td style={muted}>{ERASE_SAYS[f.erase]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={download} disabled={busy} className="text-sm px-4 py-2 rounded border text-white disabled:opacity-50" style={{ borderColor: "rgba(255,255,255,0.3)" }}>↓ Download their data</button>
              </div>
              <div className="rounded-lg border p-3 space-y-2" style={{ borderColor: "rgba(248,113,113,0.4)" }}>
                <p className="text-sm text-white font-medium">Erase their data</p>
                <p className="text-xs" style={muted}>This can&apos;t be undone. Contact records and forms are deleted; their login, crew record and staff profile become “Removed person” and can&apos;t sign in, so shows, bookings and money still add up. Download their data first if they asked for a copy.</p>
                <div className="flex flex-wrap gap-2 items-center">
                  <label htmlFor="gdpr-confirm" className="text-xs" style={muted}>Type ERASE to confirm</label>
                  <input id="gdpr-confirm" value={confirm} onChange={e => setConfirm(e.target.value)} className={`${inp} w-32`} style={inpStyle} autoComplete="off" />
                  <button type="button" onClick={erase} disabled={busy || confirm !== "ERASE"} className="text-sm px-4 py-2 rounded text-white disabled:opacity-40" style={{ backgroundColor: "#dc2626" }}>Erase</button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
