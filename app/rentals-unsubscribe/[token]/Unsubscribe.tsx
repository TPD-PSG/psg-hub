"use client";

import { useState } from "react";

export default function Unsubscribe({ token, email, already }: { token: string; email: string; already: boolean }) {
  const [done, setDone] = useState(already);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (done) return <>
    <h1 style={{ margin: 0, fontSize: 22 }}>You&apos;re unsubscribed</h1>
    <p style={{ margin: 0 }}>{email} won&apos;t get the Friday offers email any more. Emails about your quotes and hires carry on as usual.</p>
    <p style={{ margin: 0, fontSize: 13, color: "var(--tws-muted)" }}>Changed your mind? Tick &quot;Send me the Friday offers&quot; next time you send a basket from our website.</p>
  </>;
  return <>
    <h1 style={{ margin: 0, fontSize: 22 }}>Unsubscribe from the Friday offers?</h1>
    <p style={{ margin: 0 }}>{email} will stop getting our weekly rental offers. Emails about your quotes and hires carry on as usual.</p>
    {err && <p role="alert" style={{ margin: 0, color: "var(--tws-bad-ink)" }}>{err}</p>}
    <button type="button" disabled={busy} style={{ alignSelf: "flex-start", background: "#3d63ff", color: "#fff", border: 0, padding: "12px 20px", fontWeight: 700, cursor: "pointer" }}
      onClick={async () => {
        setBusy(true); setErr(null);
        const r = await fetch(`/api/rentals-email/u/${token}`, { method: "POST" }).catch(() => null);
        const j = r ? await r.json().catch(() => ({})) : {};
        setBusy(false);
        if (r?.ok) setDone(true); else setErr(j.error ?? "That didn't go through. Try again.");
      }}>{busy ? "Unsubscribing…" : "Unsubscribe"}</button>
  </>;
}
