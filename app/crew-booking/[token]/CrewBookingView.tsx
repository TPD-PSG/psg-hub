"use client";

// Replacing TeamTrack, stage 2b: what someone sees from their crew booking link: the job, their days
// and times, where, what to wear, the crew chief and hotel, and Accept / Can't do it. Made for a
// phone, with no login and no Hub menus. No rates or costs.
import MyStays from "@/components/MyStays";
import type { MyStay } from "@/lib/crewStayCore";
import { useState } from "react";
import { inPack } from "@/lib/crewInfoPackCore";

export type BookingView = {
  name: string; status: string; answer: string | null; reply: string | null; past: boolean; canAnswer: boolean; message: string;
  job: {
    role: string; name: string; days: string[]; where: string | null; wear: string | null; notes: string | null; hotel: string | null; hotelNote: string | null; stays?: MyStay[];
    chief: { name: string; phone: string | null } | null; pm: string | null; company: string; phone: string | null;
  };
};

const page: React.CSSProperties = { minHeight: "100vh", background: "#f4f5f7", color: "#1a1d21", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", padding: "24px max(16px, env(safe-area-inset-left, 0px))" };
const cardS: React.CSSProperties = { background: "#fff", border: "1px solid #dfe2e7", borderRadius: 12, maxWidth: 480, margin: "0 auto", overflow: "hidden" };
const label: React.CSSProperties = { fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5f626a", margin: "0 0 4px" };

export default function CrewBookingView({ token, initial }: { token: string; initial: BookingView | null }) {
  const [v, setV] = useState(initial);
  const [note, setNote] = useState("");
  const [saying, setSaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  if (!v) return (
    <main style={{ ...page, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ ...cardS, padding: 20, textAlign: "center" }}><h1 style={{ fontSize: 20, margin: 0 }}>This link isn&apos;t working</h1>
        <p style={{ color: "#5f626a" }}>The booking may have been withdrawn. If you were expecting one, get in touch with whoever booked you.</p></div>
    </main>
  );

  async function answer(a: "accepted" | "declined") {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/crew-booking/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: a, note }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setV(j); setSaying(false); } else setErr(j.error ?? "That didn't send. Try again.");
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function downloadPack() {
    setMaking(true); setErr(null);
    try {
      const r = await fetch(`/api/crew-booking/${token}/pack`);
      const pack = await r.json().catch(() => ({}));
      if (!r.ok) setErr(pack.error ?? "Couldn't get the info pack. Try again.");
      else await (await import("@/lib/crewInfoPackPdf")).downloadInfoPack(pack);
    } catch { setErr("Couldn't make the info pack. Try again."); }
    finally { setMaking(false); }
  }

  const j = v.job;
  const good = v.answer === "accepted" && !["declined", "released"].includes(v.status);
  const tone = good ? { background: "#dcfce7", color: "#14532d" } : v.canAnswer ? { background: "#fef3c7", color: "#78350f" } : { background: "#eef0f3", color: "#3f434a" };
  const btn = (bg: string, fg: string): React.CSSProperties => ({ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: bg, color: fg, fontSize: 16, fontWeight: 700, cursor: "pointer" });
  return (
    <main style={page}>
      <div style={cardS}>
        <header style={{ borderBottom: "6px solid #0d1266", padding: "16px 20px", display: "flex", alignItems: "center", minHeight: 56 }}>
          <img src="/psg-logo.png" alt="Production Solutions Group" style={{ maxHeight: 52, maxWidth: "70%", objectFit: "contain" }} />
        </header>
        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          <h1 style={{ fontSize: 24, lineHeight: 1.2, margin: 0 }}>Hi {v.name}</h1>
          <div role="status" style={{ ...tone, padding: "12px 14px", borderRadius: 8, fontWeight: 600 }}>{v.message}</div>
          <div>
            <p style={label}>Your job</p>
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{j.role}</p>
            <p style={{ margin: 0, color: "#3f434a" }}>{j.name}</p>
          </div>
          {j.days.length > 0 && (
            <div><p style={label}>Your days</p>
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>{j.days.map(d => <li key={d}>{d}</li>)}</ul></div>
          )}
          {j.where && <div><p style={label}>Where</p><p style={{ margin: 0 }}>{j.where}</p></div>}
          {j.chief && (
            <div style={{ border: "1px solid #dfe2e7", borderRadius: 8, padding: 12 }}>
              <p style={label}>Report to the crew chief</p>
              <p style={{ margin: 0, fontWeight: 700 }}>{j.chief.name}</p>
              {j.chief.phone && <p style={{ margin: "4px 0 0" }}><a href={`tel:${j.chief.phone.replace(/\s+/g, "")}`} style={{ color: "#0d1266", fontWeight: 600 }}>Call {j.chief.phone}</a></p>}
            </div>
          )}
          {j.wear && <div><p style={label}>What to wear</p><p style={{ margin: 0 }}>{j.wear}</p></div>}
          {j.stays?.length ? <div><p style={label}>Hotel</p><MyStays stays={j.stays} muted={{ color: "#5f626a" }} link={{ color: "#0d1266" }} /></div> : j.hotel && <div><p style={label}>Hotel</p><p style={{ margin: 0 }}>{j.hotel}{j.hotelNote ? `: ${j.hotelNote}` : ""}</p></div>}
          {j.notes && <div><p style={label}>Notes</p><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{j.notes}</p></div>}
          {(j.pm || j.phone) && <p style={{ margin: 0, color: "#5f626a", fontSize: 14 }}>{j.pm ? `Your PM is ${j.pm}. ` : ""}{j.phone ? <>Questions? Call <a href={`tel:${j.phone.replace(/\s+/g, "")}`} style={{ color: "#0d1266" }}>{j.phone}</a>.</> : null}</p>}
          {inPack(v.status) && !v.message.toLowerCase().includes("cancelled") && (
            <button disabled={making} onClick={downloadPack} style={{ minHeight: 48, borderRadius: 8, border: "2px solid #0d1266", background: "#fff", color: "#0d1266", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{making ? "Making it…" : "Download the crew info pack (PDF)"}</button>
          )}
          {v.reply && !saying && <p style={{ margin: 0, color: "#5f626a", fontSize: 14 }}>Your note: {v.reply}</p>}
          {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
          {v.canAnswer && !saying && (
            <div style={{ display: "flex", gap: 12 }}>
              {v.answer !== "accepted" && <button disabled={busy} onClick={() => answer("accepted")} style={btn("#15803d", "#fff")}>{v.status === "pencil" ? "I can hold the dates" : "Accept"}</button>}
              <button disabled={busy} onClick={() => setSaying(true)} style={btn("#eef0f3", "#1a1d21")}>I can&apos;t do it</button>
            </div>
          )}
          {saying && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <label style={{ fontSize: 14 }}>Anything to tell us? (optional)
                <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={3} style={{ width: "100%", boxSizing: "border-box", marginTop: 4, padding: 8, borderRadius: 8, border: "1px solid #c9cdd4", font: "inherit" }} />
              </label>
              <div style={{ display: "flex", gap: 12 }}>
                <button disabled={busy} onClick={() => answer("declined")} style={btn("#b91c1c", "#fff")}>{busy ? "Sending…" : "Tell them I can't do it"}</button>
                <button disabled={busy} onClick={() => setSaying(false)} style={btn("#eef0f3", "#1a1d21")}>Back</button>
              </div>
            </div>
          )}
          <p style={{ margin: 0, color: "#5f626a", fontSize: 12 }}>{j.company}. This link is just for you.</p>
        </div>
      </div>
    </main>
  );
}
