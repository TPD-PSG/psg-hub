"use client";
// Hub Settings → Teams and Zoom links (meeting polls stage 5): when a poll's time is picked for a
// Teams or Zoom meeting, the Hub can make the meeting and its link. Each is set up once in Railway;
// this shows whether it is, and checks the connection works (nothing is made).
import { useEffect, useState } from "react";

type Status = { teams: { ready: boolean; microsoft365: boolean }; zoom: { ready: boolean } };
const muted = { color: "var(--psg-muted)" };
const btn = "text-sm px-3 py-1.5 rounded text-white disabled:opacity-50";
const btnStyle = { border: "1px solid var(--psg-card-border)" };

export default function MeetingLinksPanel() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { fetch("/api/admin/meeting-links").then(r => (r.ok ? r.json() : null)).then(setS).catch(() => {}); }, []);
  if (!s) return null;

  async function check(provider: "teams" | "zoom") {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/meeting-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider }) });
    const d = await r.json().catch(() => null);
    setBusy(false);
    const name = provider === "teams" ? "Teams" : "Zoom";
    setMsg(d?.check?.ok ? { ok: true, text: `${name} is connected and working.` } : { ok: false, text: `${name}: ${d?.check?.error ?? d?.error ?? "that didn't work"}` });
  }

  return (
    <div className="rounded-xl border p-6 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div>
        <h2 className="font-semibold text-white">Teams and Zoom links</h2>
        <p className="text-sm mt-1" style={muted}>When a meeting poll&apos;s time is picked for a Teams or Zoom meeting, the Hub can make the meeting and put its link in everyone&apos;s invite. Until it&apos;s set up, organisers paste the link in.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-lg border p-4 space-y-2" style={btnStyle} aria-label="Teams">
          <h3 className="text-sm font-semibold text-white">Teams {s.teams.ready ? <span style={{ color: "#6ee7b7" }}><span aria-hidden className="inline-block w-2 h-2 rounded-full mr-1 align-middle" style={{ backgroundColor: "#6ee7b7" }} />On</span> : <span style={muted}>· Off</span>}</h3>
          <p className="text-xs" style={muted}>{s.teams.ready
            ? "The Hub makes the Teams meeting in the organiser's Outlook calendar (they host it)."
            : s.teams.microsoft365
              ? "The Hub's Microsoft 365 app is set up. To switch this on: give the app the Calendars.ReadWrite application permission in Microsoft Entra (with admin consent), then add MEETING_LINKS_TEAMS = on in Railway › Variables."
              : "Needs the Hub's Microsoft 365 app (the one that sends email) set up first."}</p>
          {s.teams.ready && <button type="button" disabled={busy} onClick={() => check("teams")} className={btn} style={btnStyle}>Check it works</button>}
        </section>
        <section className="rounded-lg border p-4 space-y-2" style={btnStyle} aria-label="Zoom">
          <h3 className="text-sm font-semibold text-white">Zoom {s.zoom.ready ? <span style={{ color: "#6ee7b7" }}><span aria-hidden className="inline-block w-2 h-2 rounded-full mr-1 align-middle" style={{ backgroundColor: "#6ee7b7" }} />On</span> : <span style={muted}>· Off</span>}</h3>
          <p className="text-xs" style={muted}>{s.zoom.ready
            ? "The Hub makes the Zoom meeting on PSG's account. Organisers with a Zoom user on the account host their own; others are hosted by ZOOM_HOST_EMAIL (or the account owner)."
            : "To switch this on: in the Zoom App Marketplace make a Server-to-Server OAuth app with the scopes to create, update and delete meetings and read users, then add ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET in Railway › Variables."}</p>
          {s.zoom.ready && <button type="button" disabled={busy} onClick={() => check("zoom")} className={btn} style={btnStyle}>Check it works</button>}
        </section>
      </div>
      {msg && <p role="status" className="text-sm" style={{ color: msg.ok ? "#6ee7b7" : "#fca5a5" }}>{msg.text}</p>}
    </div>
  );
}
