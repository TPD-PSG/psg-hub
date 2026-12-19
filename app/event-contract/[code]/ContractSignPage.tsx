"use client";

// An event contract or variation to sign: the wording, then a tick, their name, position and a drawn signature.
// They can save the PDF at any time; once signed it shows who signed and when.
import { useEffect, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import { BAD, MUTED, TINT, button, card, doc, input, label, page } from "@/lib/recPublicStyle";

type View = { id: number; kind: string; title: string; body: string; status: string; partyName: string | null; event: string; signedName: string | null; position: string | null; signedAt: string | null; signature: string | null };

export default function ContractSignPage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    fetch(`/api/event-contract/${code}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(setV).catch(() => setV("missing"));
  }, [code]);

  async function sign() {
    if (!code) return;
    setSending(true); setError(null);
    const r = await fetch(`/api/event-contract/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agree, name, position, signature: sig }) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError(d.error ?? "That didn't work. Please try again."); else setV(d);
  }
  async function pdf() {
    if (!v || v === "missing") return;
    const { buildContractPdf } = await import("@/lib/eventContractPdf");
    (await buildContractPdf(v)).save(`${v.event} ${v.title}.pdf`.replace(/[\\/:*?"<>|]+/g, "-"));
  }

  const off = sending || !agree || name.trim().length < 2 || !sig;
  return (
    <main style={page}>
      <div style={card(760)}>
        {v === null ? <p style={{ margin: 0 }}>Loading…</p> : v === "missing" ? (
          <><h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1><p style={{ margin: 0, color: MUTED }}>It may have been changed or replaced. Please reply to the email it came in.</p></>
        ) : (
          <>
            <div style={label}>Production Solutions Group · {v.event}</div>
            <h1 style={{ margin: 0, fontSize: 22, lineHeight: 1.25 }}>{v.title}</h1>
            <div style={{ ...doc, maxHeight: 560 }}>{v.body}</div>
            <button type="button" onClick={pdf} style={{ alignSelf: "flex-start", background: "none", border: 0, color: MUTED, textDecoration: "underline", fontSize: 14, cursor: "pointer", padding: 0 }}>Save as PDF</button>
            {v.status === "sent" ? (
              <>
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15 }}>
                  <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 4 }} />
                  {`I've read this${v.kind === "contract" ? ", including the PSG Event Terms and Conditions," : ""} and I'm authorised to agree it for ${v.partyName ?? "the client"}.`}
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your full name</span><input style={input} value={name} maxLength={120} autoComplete="name" onChange={e => setName(e.target.value)} /></label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your position (optional)</span><input style={input} value={position} maxLength={120} autoComplete="organization-title" onChange={e => setPosition(e.target.value)} /></label>
                <SignaturePad label="Sign here with your finger or mouse" onChange={setSig} />
                {error && <p role="alert" style={{ margin: 0, color: BAD }}>{error}</p>}
                <button type="button" style={button(off)} disabled={off} onClick={sign}>{sending ? "Signing…" : "Sign"}</button>
              </>
            ) : (
              <div style={{ background: TINT, padding: 14 }}>
                <strong>{`Signed by ${v.signedName}${v.position ? `, ${v.position}` : ""}${v.signedAt ? ` on ${new Date(v.signedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}. Thank you!`}</strong>
                <p style={{ margin: "6px 0 0", color: MUTED }}>Save the signed copy as a PDF above. Any changes from now on come to you as a variation to sign.</p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
