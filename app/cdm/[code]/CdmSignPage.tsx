"use client";

// A CDM appointment letter to sign: the letter, then a tick, their name, position and a drawn signature.
// Once they've signed, a PSG director countersigns and they're emailed the signed copy. They can save
// the PDF here at any time.
import { useEffect, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import { BAD, MUTED, TINT, button, card, doc, input, label, page } from "@/lib/recPublicStyle";
import { clientAppoints } from "@/lib/hsCdmCore";
import type { CdmPdfLetter } from "@/lib/hsCdmPdf";

type View = CdmPdfLetter & { title: string };

export default function CdmSignPage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = (c: string) => fetch(`/api/cdm/${c}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(setV).catch(() => setV("missing"));
  useEffect(() => { if (code) load(code); }, [code]);

  async function sign() {
    if (!code) return;
    setSending(true); setError(null);
    const r = await fetch(`/api/cdm/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agree, name, position, signature: sig }) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError(d.error ?? "That didn't work. Please try again.");
    else load(code);
  }
  async function pdf() {
    if (!v || v === "missing") return;
    const [{ buildCdmPdf }, { fetchLogoAsset }] = await Promise.all([import("@/lib/hsCdmPdf"), import("@/lib/exports")]);
    buildCdmPdf(v, await fetchLogoAsset()).save(`CDM-appointment-${v.id}.pdf`);
  }

  const off = sending || !agree || name.trim().length < 2 || !sig;
  return (
    <main style={page}>
      <div style={card(720)}>
        {v === null ? <p style={{ margin: 0 }}>Loading…</p> : v === "missing" ? (
          <><h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1><p style={{ margin: 0, color: MUTED }}>The letter may have been changed or replaced. Please reply to the email it came in.</p></>
        ) : (
          <>
            <div style={label}>{v.company} · {v.production}</div>
            <h1 style={{ margin: 0, fontSize: 22, lineHeight: 1.25 }}>{v.title}</h1>
            <div style={{ ...doc, maxHeight: 520 }}>{v.body}</div>
            <button type="button" onClick={pdf} style={{ alignSelf: "flex-start", background: "none", border: 0, color: MUTED, textDecoration: "underline", fontSize: 14, cursor: "pointer", padding: 0 }}>Save as PDF</button>
            {v.status === "sent" ? (
              <>
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15 }}>
                  <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 4 }} />
                  {clientAppoints(v.kind) ? `I've read this letter and I'm authorised to make this appointment for ${v.partyName}.` : `I've read this letter and I'm authorised to accept this appointment for ${v.partyName}.`}
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your full name</span><input style={input} value={name} maxLength={120} autoComplete="name" onChange={e => setName(e.target.value)} /></label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your position (optional)</span><input style={input} value={position} maxLength={120} autoComplete="organization-title" placeholder="e.g. Producer, Director" onChange={e => setPosition(e.target.value)} /></label>
                <SignaturePad label="Sign here with your finger or mouse" onChange={setSig} />
                {error && <p role="alert" style={{ margin: 0, color: BAD }}>{error}</p>}
                <button type="button" style={button(off)} disabled={off} onClick={sign}>{sending ? "Signing…" : "Sign"}</button>
              </>
            ) : (
              <div style={{ background: TINT, padding: 14 }}>
                <strong>Signed by {v.partySignedName}{v.partyPosition ? `, ${v.partyPosition}` : ""}. Thank you!</strong>
                <p style={{ margin: "6px 0 0", color: MUTED }}>{v.status === "signed" ? `${v.company} has countersigned. The signed copy was emailed to you, and you can save it above.` : `${v.company} will countersign, then email you the signed copy.`}</p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
