"use client";

// The talent pool: someone agrees to us keeping their details for another period, or asks us to delete them now.
import { useEffect, useState } from "react";
import { BAD, MUTED, button, card, label, page } from "@/lib/recPublicStyle";

type View = { name: string; company: string; until: string; months: number };
const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

export default function StayPage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [done, setDone] = useState<{ deleted: boolean; until?: string } | null>(null);
  const [sure, setSure] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    let on = true;
    fetch(`/api/careers/stay/${code}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(x => { if (on) setV(x); }).catch(() => { if (on) setV("missing"); });
    return () => { on = false; };
  }, [code]);
  const answer = async (yes: boolean) => {
    if (!code) return;
    setSending(true); setError(null);
    const r = await fetch(`/api/careers/stay/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ yes }) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError(d.error ?? "That didn't work. Please try again.");
    else setDone(d);
  };
  const company = v && v !== "missing" ? v.company : "";
  return (
    <main style={page}>
      <div style={card()}>
        {done ? (
          <><div style={label}>{company}</div><h1 style={{ margin: 0, fontSize: 22 }}>{done.deleted ? "Your details are deleted" : "Thank you"}</h1>
            <p style={{ margin: 0, color: MUTED }}>{done.deleted ? "We've deleted your application and anything you sent us. Good luck with everything." : `We'll keep your details until ${longDate(done.until!)} and get in touch if a job comes up that suits you.`}</p></>
        ) : v === null ? <p style={{ margin: 0 }}>Loading…</p> : v === "missing" ? (
          <><h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1><p style={{ margin: 0, color: MUTED }}>You may have answered already. If not, please reply to the email we sent you.</p></>
        ) : (
          <>
            <div style={label}>{v.company}</div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Can we keep your details, {v.name}?</h1>
            <p style={{ margin: 0, color: MUTED, lineHeight: 1.55 }}>When you applied, you said we could keep your details in case another job came up. We&apos;d like to keep them for another {v.months} months. We only use them to get in touch about jobs with us, and we never pass them on.</p>
            {error && <p role="alert" style={{ margin: 0, color: BAD }}>{error}</p>}
            <button type="button" style={button(sending)} disabled={sending} onClick={() => answer(true)}>Yes, keep my details</button>
            {sure ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <p style={{ margin: 0 }}>This deletes your application, CV and anything else you sent us, now. It can&apos;t be undone.</p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button type="button" style={{ ...button(sending), background: BAD }} disabled={sending} onClick={() => answer(false)}>Delete my details</button>
                  <button type="button" style={{ ...button(), background: "#fff", color: "#000c3b", border: "1px solid #d5dbf0" }} onClick={() => setSure(false)}>Go back</button>
                </div>
              </div>
            ) : (
              <button type="button" style={{ ...button(), background: "#fff", color: "#000c3b", border: "1px solid #d5dbf0" }} onClick={() => setSure(true)}>No, please delete my details now</button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
