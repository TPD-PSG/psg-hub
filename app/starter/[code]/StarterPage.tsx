"use client";

// The new starter form: address, date of birth, National Insurance number, bank details and an
// emergency contact, then the company's policies to read and sign. Sent once; bank and NI are kept sealed.
import { useEffect, useState } from "react";
import { BAD, MUTED, TINT, button, card, doc, input, label, page } from "@/lib/recPublicStyle";

type View = { company: string; name: string; jobTitle: string; startDate: string; done: boolean; policies: { id: number; title: string; body: string; version: number }[] };
const FIELDS: { k: string; l: string; type?: string; auto?: string; hint?: string; mode?: "numeric" | "text" }[] = [
  { k: "address", l: "Home address" },
  { k: "dateOfBirth", l: "Date of birth", type: "date", auto: "bday" },
  { k: "niNumber", l: "National Insurance number", hint: "Two letters, six numbers and a letter, like AB 12 34 56 C" },
  { k: "bankName", l: "Name on your bank account" },
  { k: "sortCode", l: "Sort code", mode: "numeric", hint: "6 numbers" },
  { k: "accountNumber", l: "Account number", mode: "numeric", hint: "8 numbers" },
  { k: "emergencyName", l: "Emergency contact's name" },
  { k: "emergencyRelationship", l: "Who they are to you", hint: "e.g. Partner, parent" },
  { k: "emergencyPhone", l: "Their phone number", type: "tel" },
];

export default function StarterPage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [f, setF] = useState<Record<string, string>>({});
  const [read, setRead] = useState<number[]>([]);
  const [signName, setSignName] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const load = (c: string) => fetch(`/api/careers/starter/${c}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(setV).catch(() => setV("missing"));
  useEffect(() => { if (code) load(code); }, [code]);

  const send = async () => {
    if (!code) return;
    setSending(true); setError(null);
    const r = await fetch(`/api/careers/starter/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, policyIds: read, signName }) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError({ text: d.error ?? "That didn't work. Please try again.", field: d.field });
    else load(code);
  };

  return (
    <main style={page}>
      <div style={card()}>
        {v === null ? <p style={{ margin: 0 }}>Loading…</p> : v === "missing" ? (
          <><h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1><p style={{ margin: 0, color: MUTED }}>Please reply to the email we sent you.</p></>
        ) : v.done ? (
          <><div style={{ ...label }}>{v.company}</div><h1 style={{ margin: 0, fontSize: 22 }}>Thank you, {v.name.split(" ")[0]}</h1><p style={{ margin: 0, color: MUTED }}>We&apos;ve got your new starter form. See you on {v.startDate}. If anything changes, reply to our email.</p></>
        ) : (
          <>
            <div style={label}>{v.company}</div>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.2 }}>Your new starter form</h1>
            <p style={{ margin: 0, color: MUTED }}>{v.jobTitle}, starting {v.startDate}. We need these for payroll and in case of an emergency. Your bank details and National Insurance number are kept private and only go to our finance team.</p>
            {FIELDS.map(x => (
              <label key={x.k} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={label}>{x.l}</span>
                {x.k === "address" ? <textarea style={{ ...input, minHeight: 80, ...(error?.field === x.k ? { borderColor: BAD } : {}) }} autoComplete="street-address" value={f[x.k] ?? ""} maxLength={400} onChange={e => setF({ ...f, [x.k]: e.target.value })} />
                  : <input style={{ ...input, ...(error?.field === x.k ? { borderColor: BAD } : {}) }} type={x.type ?? "text"} inputMode={x.mode} autoComplete={x.auto ?? "off"} value={f[x.k] ?? ""} maxLength={120} onChange={e => setF({ ...f, [x.k]: e.target.value })} />}
                {x.hint && <span style={{ fontSize: 13, color: MUTED }}>{x.hint}</span>}
              </label>
            ))}
            {v.policies.length > 0 && (
              <>
                <h2 style={{ margin: "8px 0 0", fontSize: 18 }}>Our policies</h2>
                <p style={{ margin: 0, color: MUTED }}>Please read each one and tick to say you agree.</p>
                {v.policies.map(p => (
                  <div key={p.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={label}>{p.title}</div>
                    <div style={doc}>{p.body}</div>
                    <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15, ...(error?.field === "policies" && !read.includes(p.id) ? { color: BAD } : {}) }}>
                      <input type="checkbox" checked={read.includes(p.id)} onChange={e => setRead(e.target.checked ? [...read, p.id] : read.filter(x => x !== p.id))} style={{ marginTop: 4 }} /> I&apos;ve read and agree to the {p.title}
                    </label>
                  </div>
                ))}
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Type your full name to sign</span><input style={{ ...input, ...(error?.field === "signName" ? { borderColor: BAD } : {}) }} value={signName} maxLength={120} autoComplete="name" onChange={e => setSignName(e.target.value)} /></label>
              </>
            )}
            {error && <p role="alert" style={{ margin: 0, color: BAD, background: TINT, padding: 10 }}>{error.text}</p>}
            <button type="button" style={button(sending)} disabled={sending} onClick={send}>{sending ? "Sending…" : "Send my form"}</button>
          </>
        )}
      </div>
    </main>
  );
}
