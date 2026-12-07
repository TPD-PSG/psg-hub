"use client";

// Crew app (stage 3a, 7 Dec 2026): on a crew profile, whether they have the crew app, and the button
// to invite them (an email with a set-your-password link; the link to copy if email can't go).
import { useCallback, useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";

type Status = { email: string | null; hasApp: boolean; loginEmail: string | null; invitedAt: string | null; inviteExpires: string | null };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };

export default function CrewAppPanel({ crewId, canEdit }: { crewId: number; canEdit: boolean }) {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const load = useCallback(() => { fetch(`/api/crew/${crewId}/app-invite`).then(r => (r.ok ? r.json() : null)).then(d => d && setS(d)).catch(() => {}); }, [crewId]);
  useEffect(load, [load]);
  if (!s) return null;

  async function invite() {
    setBusy(true); setMsg(null);
    const r = await fetch(`/api/crew/${crewId}/app-invite`, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: d.error ?? "That didn't work" });
    setS(d);
    setMsg(d.linked ? { ok: true, text: "Their existing crew app login is now linked to this profile." }
      : d.emailed ? { ok: true, text: `Invite emailed to ${d.email}. The link lasts 7 days.` }
        : { ok: true, text: "The invite couldn't be emailed from here. Send them this link (it lasts 7 days):", link: `${window.location.origin}${d.link}` });
  }

  return (
    <section aria-label="Crew app" className="rounded-lg border p-4 space-y-2" style={card}>
      <h2 className="text-white font-semibold m-0">Crew app</h2>
      {s.hasApp ? <p className="text-sm m-0 text-green-300">Has the crew app{s.loginEmail ? ` (signs in as ${s.loginEmail})` : ""}. Their shifts and offers show there.</p>
        : s.invitedAt ? <p className="text-sm m-0" style={muted}>Invited {fmtDate(s.invitedAt)}; not set up yet. The link runs out {s.inviteExpires ? fmtDate(s.inviteExpires) : "soon"}.</p>
          : <p className="text-sm m-0" style={muted}>Not on the crew app yet. With it they see their shifts, accept work and find where to go. Without it, their private links still work.</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm m-0 ${msg.ok ? "text-green-300" : "text-red-300"}`}>{msg.text}{msg.link && <span className="block mt-1 select-all break-all text-white">{msg.link}</span>}</p>}
      {canEdit && !s.hasApp && (
        <button disabled={busy || !s.email} onClick={invite} className="px-3 py-2 rounded text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
          {busy ? "Sending…" : s.invitedAt ? "Send the invite again" : "Invite to the crew app"}
        </button>
      )}
      {canEdit && !s.hasApp && !s.email && <p className="text-xs m-0" style={muted}>Add their email first.</p>}
    </section>
  );
}
