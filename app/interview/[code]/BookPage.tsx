"use client";

// What an applicant sees from their interview booking link: the job, the times offered, and one
// button. Once they choose, it's booked and they're emailed the details with a calendar file.
import { useEffect, useState } from "react";

type View = { title: string; job: string; company: string; firstName: string; status: string; lengthMins: number; where: string; booked: string | null; slots: { id: number; line: string }[] };

const NAVY = "#000c3b", BLUE = "#2b3ba8", LINE = "#d5dbf0", MUTED = "#4a5280";
const FONT = "var(--nl-font-body, Montserrat), system-ui, -apple-system, Segoe UI, sans-serif";
const CAPS = "var(--nl-font-caps, 'Josefin Sans'), var(--nl-font-body, Montserrat), sans-serif";
const page: React.CSSProperties = { minHeight: "100vh", background: NAVY, color: NAVY, fontFamily: FONT, padding: "24px max(16px, env(safe-area-inset-left, 0px)) 40px" };
const card: React.CSSProperties = { background: "#fff", borderTop: `6px solid ${BLUE}`, padding: 20, maxWidth: 520, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 };
const label: React.CSSProperties = { fontFamily: CAPS, fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase", color: MUTED };

export default function BookPage({ code }: { code: string | null }) {
  const [v, setV] = useState<View | null | "missing">(code ? null : "missing");
  const [pick, setPick] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = (c: string) => fetch(`/api/careers/interview/${c}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(setV).catch(() => setV("missing"));
  useEffect(() => { if (code) load(code); }, [code]);

  const book = async () => {
    if (!pick || !code) return;
    setSending(true); setError(null);
    const r = await fetch(`/api/careers/interview/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slotId: pick }) });
    const d = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) setError(d.error ?? "That didn't work. Please try again.");
    load(code);
  };

  return (
    <main style={page}>
      <div style={card}>
        {v === null ? <p style={{ margin: 0 }}>Loading…</p> : v === "missing" ? (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>This link isn&apos;t working</h1>
            <p style={{ margin: 0, color: MUTED }}>It may have been cancelled or replaced. Please reply to the email we sent you.</p>
          </>
        ) : (
          <>
            <div style={label}>{v.company}</div>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.2 }}>{v.title}: {v.job}</h1>
            <p style={{ margin: 0, color: MUTED }}>{v.lengthMins < 60 ? `${v.lengthMins} minutes` : `${v.lengthMins / 60} hour${v.lengthMins > 60 ? "s" : ""}`} · {v.where}</p>
            {v.status === "booked" ? (
              <div style={{ background: "#eef1fb", padding: 14 }}>
                <strong>You&apos;re booked for {v.booked} (UK time).</strong>
                <p style={{ margin: "6px 0 0", color: MUTED }}>We&apos;ve emailed you the details with a calendar file. If you can&apos;t make it, reply to that email.</p>
              </div>
            ) : v.status === "cancelled" ? (
              <p style={{ margin: 0 }}>This has been cancelled. We&apos;ll be in touch.</p>
            ) : v.slots.length ? (
              <>
                <p style={{ margin: 0 }}>Hello {v.firstName}, please choose the time that suits you (UK time).</p>
                <div role="radiogroup" aria-label="Times" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {v.slots.map(s => (
                    <label key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "12px 14px", border: `1px solid ${pick === s.id ? NAVY : LINE}`, background: pick === s.id ? "#eef1fb" : "#fff", cursor: "pointer", fontSize: 16 }}>
                      <input type="radio" name="slot" checked={pick === s.id} onChange={() => setPick(s.id)} /> {s.line}
                    </label>
                  ))}
                </div>
                {error && <p role="alert" style={{ margin: 0, color: "#b42318" }}>{error}</p>}
                <button type="button" onClick={book} disabled={!pick || sending} style={{ background: NAVY, color: "#fff", border: 0, padding: "14px 18px", fontSize: 16, fontWeight: 700, fontFamily: FONT, cursor: "pointer", opacity: !pick || sending ? 0.6 : 1 }}>
                  {sending ? "Booking…" : "Book this time"}
                </button>
                <p style={{ margin: 0, fontSize: 13, color: MUTED }}>None of these work? Reply to our email and we&apos;ll find another time.</p>
              </>
            ) : <p style={{ margin: 0 }}>The times offered have passed. Please reply to our email and we&apos;ll find another time.</p>}
          </>
        )}
      </div>
    </main>
  );
}
