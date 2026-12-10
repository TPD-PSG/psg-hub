"use client";

// Group H&S stage 2 (10 Dec 2026): on a booking link, the H&S policy in force, and a button to say
// you've read it. Once per version; shows nothing if no policy has been issued in the Hub yet.
import { useEffect, useState } from "react";

type State = { policy: { id: number; number: number; url: string } | null; read: boolean };

export default function CrewHsPolicy({ token, accent }: { token: string; accent: string }) {
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { fetch(`/api/crew-offer/${token}/hs-policy`).then(r => (r.ok ? r.json() : null)).then(setS).catch(() => {}); }, [token]);
  if (!s?.policy) return null;
  async function read() {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/crew-offer/${token}/hs-policy`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ versionId: s!.policy!.id }) }).catch(() => null);
    setBusy(false);
    const j = await r?.json().catch(() => null);
    if (r?.ok) setS(j); else setErr(j?.error ?? "That didn't send. Try again.");
  }
  return (
    <section aria-label="Health and safety" style={{ border: "1px solid #dfe2e7", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      <h2 style={{ fontSize: 15, margin: 0 }}>Health and safety</h2>
      <p style={{ margin: 0, fontSize: 14 }}>Please read our <a href={s.policy.url} target="_blank" rel="noopener noreferrer" style={{ color: accent, fontWeight: 700 }}>Health and Safety Policy</a> (version {s.policy.number}) before you work with us.</p>
      {s.read ? <p role="status" style={{ margin: 0, fontSize: 14, color: "#14532d", fontWeight: 600 }}>Thanks: you&apos;ve said you&apos;ve read it.</p>
        : <button type="button" disabled={busy} onClick={read} style={{ padding: "10px 14px", fontSize: 15, fontWeight: 700, borderRadius: 8, border: `2px solid ${accent}`, background: "#fff", color: accent, cursor: "pointer" }}>I&apos;ve read it and will follow it</button>}
      {err && <p role="alert" style={{ color: "#b91c1c", margin: 0, fontSize: 14 }}>{err}</p>}
    </section>
  );
}
