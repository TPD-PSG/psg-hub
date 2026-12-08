"use client";

// Crew app (stage 3a, 7 Dec 2026): Me. Their name, login, phone and type of work, and signing out.
// Stage 3d: their tickets and the days they can't work. 8 Dec 2026: their insurance and bank details.
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { crewUi } from "../CrewAppShell";
import MyTickets from "./MyTickets";
import MyDaysOff from "./MyDaysOff";
import MyBank from "./MyBank";
import MyInsurance from "./MyInsurance";

type Me = { name: string; email: string | null; phone: string | null; discipline: string | null; type: string };
const TYPE: Record<string, string> = { freelancer: "Freelancer (you invoice us)", crew: "Crew (we self-bill you)" };

export default function MePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/crew-app/me").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setMe(j); else setErr(j.error ?? "Couldn't load your details"); }).catch(() => setErr("Couldn't reach the Hub."));
  }, []);
  const row = (k: string, v: string | null) => v ? <div><p style={crewUi.label}>{k}</p><p style={{ margin: 0 }}>{v}</p></div> : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <h1 style={{ fontSize: 24, margin: 0 }}>Me</h1>
      {err && <p role="alert" style={{ ...crewUi.card, margin: 0, color: "#b91c1c" }}>{err}</p>}
      {me && (
        <div style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 12 }}>
          {row("Name", me.name)}{row("Login", me.email)}{row("Phone", me.phone)}{row("Work", me.discipline)}{row("How you're paid", TYPE[me.type] ?? null)}
          <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>Something wrong? Tell the office and they&apos;ll change it.</p>
        </div>
      )}
      {me && <MyInsurance />}
      {me && <MyBank />}
      {me && <MyTickets />}
      {me && <MyDaysOff />}
      <button onClick={() => signOut({ callbackUrl: "/login" })} style={{ minHeight: 48, borderRadius: 8, border: "1px solid #c9cdd4", background: "#fff", color: "#1a1d21", fontSize: 16, fontWeight: 600, cursor: "pointer" }}>Sign out</button>
    </div>
  );
}
