"use client";

// The person's offer: the letter and contract summary, then sign (typed name and a drawn signature)
// or decline. Once signed, they're emailed a copy and the new starter form link.
import { useEffect, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import { BAD, MUTED, TINT, button, card, doc, input, label, page } from "@/lib/recPublicStyle";

type View = { company: string; name: string; jobTitle: string; salary: string; hours: string | null; startDate: string; probation: string; letter: string; contract: string; status: string; signedName: string | null; signedAt: string | null };

export default function OfferPage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = (c: string) => fetch(`/api/careers/offer/${c}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(setV).catch(() => setV("missing"));
  useEffect(() => { if (code) load(code); }, [code]);

  const send = async (body: Record<string, unknown>) => {
    if (!code) return;
    setSending(true); setError(null);
    const r = await fetch(`/api/careers/offer/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError(d.error ?? "That didn't work. Please try again.");
    else load(code);
  };

  return (
    <main style={page}>
      <div style={card()}>
        {v === null ? <p style={{ margin: 0 }}>Loading…</p> : v === "missing" ? (
          <><h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1><p style={{ margin: 0, color: MUTED }}>The offer may have been withdrawn or replaced. Please reply to the email we sent you.</p></>
        ) : (
          <>
            <div style={label}>{v.company}</div>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.2 }}>Your offer: {v.jobTitle}</h1>
            <p style={{ margin: 0, color: MUTED }}>{v.salary}{v.hours ? ` · ${v.hours}` : ""} · starting {v.startDate} · probation {v.probation}</p>
            <div style={label}>Offer letter</div>
            <div style={doc}>{v.letter}</div>
            <div style={label}>Contract summary</div>
            <div style={doc}>{v.contract}</div>
            {v.status === "accepted" ? (
              <div style={{ background: TINT, padding: 14 }}><strong>Signed by {v.signedName}. Thank you!</strong><p style={{ margin: "6px 0 0", color: MUTED }}>We&apos;ve emailed you a copy, and a link to your new starter form.</p></div>
            ) : v.status === "declined" ? (
              <p style={{ margin: 0 }}>You declined this offer. Thank you for letting us know.</p>
            ) : declining ? (
              <>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Anything you&apos;d like to tell us? (optional)</span><textarea style={{ ...input, minHeight: 90 }} value={note} maxLength={1000} onChange={e => setNote(e.target.value)} /></label>
                {error && <p role="alert" style={{ margin: 0, color: BAD }}>{error}</p>}
                <button type="button" style={button(sending)} disabled={sending} onClick={() => send({ decline: true, note })}>Decline the offer</button>
                <button type="button" style={{ ...button(), background: "#fff", color: "#000c3b", border: "1px solid #000c3b" }} onClick={() => setDeclining(false)}>Back</button>
              </>
            ) : (
              <>
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15 }}><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 4 }} /> I&apos;ve read the offer letter and contract summary, and I accept the offer.</label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your full name</span><input style={input} value={name} maxLength={120} autoComplete="name" onChange={e => setName(e.target.value)} /></label>
                <SignaturePad label="Sign here with your finger or mouse" onChange={setSig} />
                {error && <p role="alert" style={{ margin: 0, color: BAD }}>{error}</p>}
                <button type="button" style={button(sending || !agree || name.trim().length < 2 || !sig)} disabled={sending || !agree || name.trim().length < 2 || !sig} onClick={() => send({ agree, name, signature: sig })}>{sending ? "Signing…" : "Sign and accept"}</button>
                <button type="button" style={{ background: "none", border: 0, color: MUTED, textDecoration: "underline", fontSize: 14, cursor: "pointer" }} onClick={() => setDeclining(true)}>I don&apos;t want to accept</button>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
