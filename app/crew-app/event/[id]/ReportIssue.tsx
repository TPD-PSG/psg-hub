"use client";
/* eslint-disable @next/next/no-img-element -- photos picked on this phone */

// Events stage 3.3: report a live issue from the crew app, with up to 4 photos. With no signal it's kept on the
// phone and sent when the signal comes back (or the next time the app opens), with the time it was reported.
import { useEffect, useState } from "react";
import { crewUi } from "../../CrewAppShell";

type Queued = { path: string; json: Record<string, unknown> };
const QUEUE = "psg-crew-issue-queue";
const readQ = (): Queued[] => { try { return JSON.parse(localStorage.getItem(QUEUE) ?? "[]"); } catch { return []; } };
const writeQ = (q: Queued[]) => { try { localStorage.setItem(QUEUE, JSON.stringify(q)); } catch { /* storage full */ } };
const toDataUrl = (file: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });

/** Send anything kept from when there was no signal. */
export async function flushIssueQueue() {
  const q = readQ();
  if (!q.length) return 0;
  const left: Queued[] = [];
  for (const it of q) {
    try { const r = await fetch(it.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(it.json) }); if (r.status >= 500) left.push(it); }
    catch { left.push(it); }
  }
  writeQ(left);
  return q.length - left.length;
}

export default function ReportIssue({ eventId, onSent }: { eventId: number; onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [place, setPlace] = useState("");
  const [photos, setPhotos] = useState<{ name: string; dataUrl: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const go = () => { flushIssueQueue().then(n => { if (n) onSent(); }).catch(() => null); };
    go();
    window.addEventListener("online", go);
    return () => window.removeEventListener("online", go);
  }, [onSent]);

  async function send() {
    if (!text.trim()) { setMsg({ ok: false, text: "Say what the issue is" }); return; }
    setBusy(true); setMsg(null);
    const path = `/api/crew-app/events/${eventId}`;
    const json = { do: "issue", text, place, photos, reportedAt: new Date().toISOString() };
    try {
      const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg({ ok: false, text: j.error ?? "That didn't send. Try again." });
      else { setMsg({ ok: true, text: "Sent to the events team." }); setText(""); setPlace(""); setPhotos([]); setOpen(false); onSent(); }
    } catch {
      writeQ([...readQ(), { path, json }]);
      setMsg({ ok: true, text: "No signal: it's saved on this phone and sends when you have signal." }); setText(""); setPlace(""); setPhotos([]); setOpen(false);
    }
    setBusy(false);
  }
  const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", marginTop: 4, padding: 10, borderRadius: 8, border: "1px solid #c9cdd4", font: "inherit", fontSize: 16 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {msg && <p role={msg.ok ? "status" : "alert"} style={{ margin: 0, color: msg.ok ? "#14532d" : "#b91c1c" }}>{msg.text}</p>}
      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setMsg(null); }} style={{ minHeight: 48, borderRadius: 8, border: "none", background: "#b91c1c", color: "#fff", fontSize: 16, fontWeight: 700 }}>Report an issue</button>
      ) : (
        <section aria-label="Report an issue" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, ...crewUi.muted }}>Someone hurt? Call 999 first, then tell the site manager.</p>
          <label style={{ fontSize: 14 }}>What&apos;s the issue<textarea rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} style={field} /></label>
          <label style={{ fontSize: 14 }}>Where (optional)<input maxLength={120} value={place} onChange={e => setPlace(e.target.value)} style={field} /></label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {photos.map((p, i) => <button key={i} type="button" aria-label="Take this photo off" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} style={{ padding: 0, border: 0, background: "none" }}><img src={p.dataUrl} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 8 }} /></button>)}
            {photos.length < 4 && <label style={{ minHeight: 44, padding: "0 12px", display: "inline-flex", alignItems: "center", borderRadius: 8, border: "1px solid #c9cdd4", fontWeight: 600 }}>Add a photo<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" style={{ display: "none" }} onChange={async e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) { if (file.size > 6 * 1024 * 1024) setMsg({ ok: false, text: "That photo is too big (6 MB at most)" }); else setPhotos([...photos, { name: file.name, dataUrl: await toDataUrl(file) }]); } }} /></label>}
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" disabled={busy} onClick={() => void send()} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: "#b91c1c", color: "#fff", fontSize: 16, fontWeight: 700 }}>{busy ? "Sending…" : "Send"}</button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} style={{ flex: 1, minHeight: 48, borderRadius: 8, border: "none", background: "#eef0f3", color: "#1a1d21", fontSize: 16, fontWeight: 700 }}>Cancel</button>
          </div>
        </section>
      )}
    </div>
  );
}
