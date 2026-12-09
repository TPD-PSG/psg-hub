"use client";
// Hub Settings → Phone app review login (phone apps stage 9): the sample logins Apple's and Google's
// reviewers use to try PSG Hub and TWS Hub. They only see sample data made here.
import { useEffect, useState } from "react";

type Status = { codeSet: boolean; emails: { psg: string; tws: string }; made: boolean; madeAt: string | null };
const muted = { color: "var(--psg-muted)" };
const btn = "text-sm px-3 py-1.5 rounded text-white disabled:opacity-50";
const btnStyle = { border: "1px solid var(--psg-card-border)" };

export default function AppReviewPanel() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { fetch("/api/admin/app-review").then(r => (r.ok ? r.json() : null)).then(setS).catch(() => {}); }, []);
  if (!s) return null;

  async function go(method: "POST" | "DELETE") {
    setBusy(true); setMsg(null); setSure(false);
    const r = await fetch("/api/admin/app-review", { method });
    const d = await r.json().catch(() => null);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: d?.error ?? "That didn't work" });
    setS(d);
    setMsg({ ok: true, text: method === "POST" ? "Sample logins and sample data made, with dates from today." : "Sample logins and sample data taken away." });
  }

  return (
    <div className="rounded-xl border p-6 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div>
        <h2 className="font-semibold text-white">Phone app review login</h2>
        <p className="text-sm mt-1" style={muted}>Apple and Google need to sign in to PSG Hub and TWS Hub to check them before they go in the stores. These two sample logins sign in with a fixed code instead of an emailed one, and only see sample data: a sample crew job (PSG Hub) and a sample workshop with one build (TWS Hub). Nothing real.</p>
      </div>
      <ul className="text-sm space-y-1 text-white">
        <li>Fixed code: {s.codeSet ? <span style={{ color: "#6ee7b7" }}>set</span> : <span style={muted}>not set. Add APP_REVIEW_CODE (any six figures) in Railway › Variables. Until then nobody can use these logins.</span>}</li>
        <li>PSG Hub login: <span className="font-mono">{s.emails.psg}</span></li>
        <li>TWS Hub login: <span className="font-mono">{s.emails.tws}</span></li>
        <li>Sample data: {s.made ? `made ${new Date(s.madeAt!).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : <span style={muted}>not made yet</span>}</li>
      </ul>
      <p className="text-xs" style={muted}>Put each email and the code in the store&apos;s review notes. Remake the sample data just before sending a new version for review, so its dates are current (that signs any reviewer out).</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => go("POST")} className={btn} style={btnStyle}>{s.made ? "Remake the sample data" : "Make the sample logins"}</button>
        {s.made && (sure
          ? <><button type="button" disabled={busy} onClick={() => go("DELETE")} className={btn} style={{ ...btnStyle, backgroundColor: "#7f1d1d" }}>Yes, take them away</button><button type="button" onClick={() => setSure(false)} className={btn} style={btnStyle}>Keep them</button></>
          : <button type="button" disabled={busy} onClick={() => setSure(true)} className={btn} style={btnStyle}>Take them away</button>)}
      </div>
      {msg && <p role="status" className="text-sm" style={{ color: msg.ok ? "#6ee7b7" : "#fca5a5" }}>{msg.text}</p>}
    </div>
  );
}
