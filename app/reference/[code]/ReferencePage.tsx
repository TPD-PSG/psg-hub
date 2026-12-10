"use client";

// A referee's form: when they worked together, the role, whether they'd employ them again, and a few lines.
import { useEffect, useState } from "react";
import { BAD, MUTED, TINT, button, card, input, label, page } from "@/lib/recPublicStyle";

type View = { referee: string; person: string; jobTitle: string; company: string; done: boolean };

export default function ReferencePage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [f, setF] = useState({ name: "", dates: "", role: "", rehire: "", text: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = (c: string) => fetch(`/api/careers/reference/${c}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(setV).catch(() => setV("missing"));
  useEffect(() => { if (code) load(code); }, [code]);
  const send = async () => {
    if (!code) return;
    setSending(true); setError(null);
    const r = await fetch(`/api/careers/reference/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError(d.error ?? "That didn't work. Please try again.");
    else load(code);
  };
  const row = (k: keyof typeof f, l: string, area = false) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={label}>{l}</span>
      {area ? <textarea style={{ ...input, minHeight: 150 }} value={f[k]} maxLength={8000} onChange={e => setF({ ...f, [k]: e.target.value })} /> : <input style={input} value={f[k]} maxLength={k === "role" ? 300 : 200} onChange={e => setF({ ...f, [k]: e.target.value })} />}
    </label>
  );
  return (
    <main style={page}>
      <div style={card()}>
        {v === null ? <p style={{ margin: 0 }}>Loading…</p> : v === "missing" ? (
          <><h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1><p style={{ margin: 0, color: MUTED }}>Please reply to the email we sent you.</p></>
        ) : v.done ? (
          <><div style={label}>{v.company}</div><h1 style={{ margin: 0, fontSize: 22 }}>Thank you</h1><p style={{ margin: 0, color: MUTED }}>We&apos;ve got your reference for {v.person}.</p></>
        ) : (
          <>
            <div style={label}>{v.company}</div>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.2 }}>A reference for {v.person}</h1>
            <p style={{ margin: 0, color: MUTED }}>Dear {v.referee}, {v.person} has been offered the job of {v.jobTitle}. What you write is kept private to our recruitment team.</p>
            {row("name", "Your name")}
            {row("dates", "When did they work with you?")}
            {row("role", "What was their role? (optional)")}
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              <legend style={{ ...label, marginBottom: 6 }}>Would you employ them again? (optional)</legend>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                {[["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]].map(([k, l]) => <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 15 }}><input type="radio" name="rehire" checked={f.rehire === k} onChange={() => setF({ ...f, rehire: k })} /> {l}</label>)}
              </div>
            </fieldset>
            {row("text", "Your reference", true)}
            {error && <p role="alert" style={{ margin: 0, color: BAD, background: TINT, padding: 10 }}>{error}</p>}
            <button type="button" style={button(sending)} disabled={sending} onClick={send}>{sending ? "Sending…" : "Send my reference"}</button>
          </>
        )}
      </div>
    </main>
  );
}
