"use client";

// Events stage 2.8 (mock-up "Proposal, as the client sees it"): the proposal, Download PDF, Choose an option, then
// Accept and sign against the PSG Event T&Cs. While it's open the page sends a beat every 15 seconds with the time
// spent on each section and option in view (a random browser id, nothing personal), so the team can see it's read.
import { useEffect, useRef, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import { BAD, MUTED, NAVY, TINT, button, card, doc, input, label, page } from "@/lib/recPublicStyle";
import ProposalView, { type Library } from "@/app/events/proposals/ProposalView";
import type { Section } from "@/lib/eventProposalCore";

type Live = {
  replaced: false; id: number; title: string; clientName: string; venue: string | null; eventDate: string | null; guests: number | null; version: number; status: string; depositPercent: number;
  sections: Section[]; lib: Library; terms: { version: number; body: string | null };
  accepted: { option: string | null; price: number | null; name: string | null; position: string | null; at: string | null; signature: string | null } | null;
};
type View = Live | { replaced: true; title: string };
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

function useTracking(code: string | null, on: boolean) {
  useEffect(() => {
    if (!code || !on) return;
    const key = `psg-proposal-${code.slice(0, 12)}`;
    let visitor = "";
    try { visitor = localStorage.getItem(key) ?? ""; } catch { /* private mode */ }
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(visitor)) {
      visitor = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");
      try { localStorage.setItem(key, visitor); } catch { /* private mode */ }
    }
    const inView = new Set<Element>();
    const io = new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? inView.add(e.target) : inView.delete(e.target))), { threshold: 0.35 });
    document.querySelectorAll("[data-track-section],[data-track-option]").forEach(el => io.observe(el));
    let acc = { seconds: 0, sections: {} as Record<string, number>, options: {} as Record<string, number> };
    const tick = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      acc.seconds += 1;
      for (const el of inView) {
        const s = (el as HTMLElement).dataset.trackSection, o = (el as HTMLElement).dataset.trackOption;
        if (s) acc.sections[s] = (acc.sections[s] ?? 0) + 1;
        if (o) acc.options[o] = (acc.options[o] ?? 0) + 1;
      }
    }, 1000);
    const send = (beacon = false) => {
      const body = JSON.stringify({ visitor, ...acc });
      acc = { seconds: 0, sections: {}, options: {} };
      if (beacon && navigator.sendBeacon) navigator.sendBeacon(`/api/event-proposal/${code}`, new Blob([body], { type: "application/json" }));
      else void fetch(`/api/event-proposal/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => null);
    };
    send(); // counts the open
    const beat = setInterval(() => { if (acc.seconds) send(); }, 15000);
    const bye = () => { if (acc.seconds) send(true); };
    window.addEventListener("pagehide", bye);
    const w = window as unknown as { __psgChoose?: (n: string) => void; __psgFlush?: () => Promise<unknown> };
    w.__psgChoose = n => { acc.options[n] = (acc.options[n] ?? 0) + 10; };
    // Before signing: send the time so far (tracking stops once it's accepted)
    w.__psgFlush = () => { const body = JSON.stringify({ visitor, ...acc }); acc = { seconds: 0, sections: {}, options: {} }; return fetch(`/api/event-proposal/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => null); };
    return () => { clearInterval(tick); clearInterval(beat); io.disconnect(); window.removeEventListener("pagehide", bye); };
  }, [code, on]);
}

export default function ProposalLinkPage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [chosen, setChosen] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [email, setEmail] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!code) return;
    fetch(`/api/event-proposal/${code}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then((d: View | "missing") => {
      setV(d);
      if (d !== "missing" && !d.replaced) setChosen(d.accepted?.option ?? d.sections.find(s => s.kind === "prices")?.options.find(o => o.recommended)?.name ?? null);
    }).catch(() => setV("missing"));
  }, [code]);
  const live = v && v !== "missing" && !v.replaced ? v : null;
  useTracking(code, !!live && live.status === "sent");

  const options = live?.sections.find(s => s.kind === "prices")?.options ?? [];
  const pick = options.find(o => o.name === chosen) ?? null;
  const choose = (n: string) => { setChosen(n); (window as unknown as { __psgChoose?: (n: string) => void }).__psgChoose?.(n); };
  const openSign = () => { setSigning(true); setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };

  async function accept() {
    if (!code) return;
    setSending(true); setError(null);
    await (window as unknown as { __psgFlush?: () => Promise<unknown> }).__psgFlush?.();
    const r = await fetch(`/api/event-proposal/${code}/accept`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ option: chosen, agree, name, position, email, signature: sig }) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError(d.error ?? "That didn't work. Please try again."); else { setV(d); setSigning(false); window.scrollTo({ top: 0, behavior: "smooth" }); }
  }
  async function pdf() {
    if (!live) return;
    const { buildProposalPdf } = await import("@/lib/eventProposalPdf");
    (await buildProposalPdf(live, live.lib)).save(`${live.title} proposal.pdf`.replace(/[\\/:*?"<>|]+/g, "-"));
  }

  if (!live) return (
    <main style={page}><div style={card(640)}>
      {v === null ? <p style={{ margin: 0 }}>Loading…</p> : v !== "missing" && v.replaced ? (
        <><h1 style={{ margin: 0, fontSize: 22 }}>There&apos;s a newer version of this proposal</h1><p style={{ margin: 0, color: MUTED }}>{v.title} has been updated. Please use the link in our latest email.</p></>
      ) : <><h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1><p style={{ margin: 0, color: MUTED }}>It may have been changed or replaced. Please reply to the email it came in.</p></>}
    </div></main>
  );

  const off = sending || !pick || pick.price == null || !agree || name.trim().length < 2 || !sig;
  const first = pick?.price != null ? Math.round(pick.price * live.depositPercent) / 100 : null;
  return (
    <main style={{ ...page, padding: "0 0 40px" }}>
      <div style={{ position: "sticky", top: 0, zIndex: 5, background: NAVY, color: "#fff", padding: "10px max(16px, env(safe-area-inset-left, 0px))", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <span style={{ ...label, color: "#c9cff0", flex: "1 1 auto" }}>Production Solutions Group</span>
        <button type="button" onClick={pdf} style={{ background: "none", border: "1px solid #fff", color: "#fff", padding: "8px 14px", fontWeight: 700, fontFamily: "inherit", cursor: "pointer" }}>Download PDF</button>
        {live.status === "sent" && <button type="button" onClick={openSign} style={{ background: "#fff", border: 0, color: NAVY, padding: "9px 14px", fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}>Accept and sign</button>}
      </div>
      <div style={{ maxWidth: 880, margin: "20px auto 0", padding: "0 max(12px, env(safe-area-inset-left, 0px))", display: "flex", flexDirection: "column", gap: 16 }}>
        {live.accepted && (
          <div style={{ background: "#fff", borderTop: "6px solid #1a7f37", padding: 18 }}>
            <strong style={{ fontSize: 18 }}>{`Thank you: you chose ${live.accepted.option}${live.accepted.price != null ? ` (${gbp(live.accepted.price)} before VAT)` : ""}.`}</strong>
            <p style={{ margin: "6px 0 0", color: MUTED }}>{`Signed by ${live.accepted.name}${live.accepted.position ? `, ${live.accepted.position}` : ""}${live.accepted.at ? ` on ${new Date(live.accepted.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}. We'll be in touch, and the first invoice follows.`}</p>
          </div>
        )}
        <ProposalView p={live} lib={live.lib} chosen={chosen} onChoose={live.status === "sent" ? choose : undefined} onAccept={live.status === "sent" ? openSign : undefined} />
        {signing && live.status === "sent" && (
          <div ref={formRef} style={{ ...card(880), margin: 0, maxWidth: "none" }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Accept and sign</h2>
            {options.length > 1 && (
              <div role="radiogroup" aria-label="Your option" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {options.map(o => <button key={o.name} type="button" role="radio" aria-checked={chosen === o.name} onClick={() => choose(o.name)} style={{ padding: "10px 14px", fontWeight: 700, fontFamily: "inherit", fontSize: 15, border: `2px solid ${NAVY}`, background: chosen === o.name ? NAVY : "#fff", color: chosen === o.name ? "#fff" : NAVY, cursor: "pointer" }}>{`${o.name}${o.price != null ? ` · ${gbp(o.price)}` : ""}`}</button>)}
              </div>
            )}
            {pick && first != null && <p style={{ margin: 0 }}>{`You're accepting ${pick.name} at ${gbp(pick.price!)} before VAT. ${live.depositPercent >= 100 ? "It's invoiced on signing." : `${live.depositPercent}% (${gbp(first)}) is invoiced on signing, and the rest before the event.`}`}</p>}
            <span style={label}>PSG Event Terms and Conditions{live.terms.version ? ` (version ${live.terms.version})` : ""}</span>
            {live.terms.body ? <div style={{ ...doc, maxHeight: 320 }}>{live.terms.body}</div> : <p style={{ margin: 0, color: MUTED }}>Ask us for the terms this proposal was sent with.</p>}
            <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15 }}>
              <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 4 }} />
              {`I've read the PSG Event Terms and Conditions and I'm authorised to accept this for ${live.clientName}.`}
            </label>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your full name</span><input style={input} value={name} maxLength={120} autoComplete="name" onChange={e => setName(e.target.value)} /></label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your position (optional)</span><input style={input} value={position} maxLength={120} autoComplete="organization-title" onChange={e => setPosition(e.target.value)} /></label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={label}>Your email (optional)</span><input type="email" style={input} value={email} maxLength={200} autoComplete="email" onChange={e => setEmail(e.target.value)} /></label>
            </div>
            <SignaturePad label="Sign here with your finger or mouse" onChange={setSig} />
            {error && <p role="alert" style={{ margin: 0, color: BAD }}>{error}</p>}
            <button type="button" style={button(off)} disabled={off} onClick={accept}>{sending ? "Signing…" : pick ? `Accept ${pick.name} and sign` : "Choose an option first"}</button>
            <p style={{ margin: 0, fontSize: 13, color: MUTED, background: TINT, padding: 10 }}>Signing here is your agreement to the contract for this event on the PSG Event Terms and Conditions.</p>
          </div>
        )}
      </div>
    </main>
  );
}
