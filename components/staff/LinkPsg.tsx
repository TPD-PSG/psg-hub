"use client";

// Replacing TeamTrack, TWS stage part a (7 Dec 2026): link a TWS staff member to the crew directory
// ("Link a PSG freelancer"), so they have one record: one set of tickets, and later one crew app login.
// Someone new to PSG is added to the directory as TWS-only. TWS rates stay here; PSG's stay with PSG.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { btnLine, card, input, label as lbl, muted, h2 } from "@/lib/twsUi";

type Linked = { crewId: number; name: string; alsoPsg: boolean; appLogin: boolean; tickets: { title: string; expiresAt: string | null; state: string }[] };
type Cand = { id: number; name: string; discipline: string | null; workerType: string; worksFor: string; sameEmail: boolean };
const STATE: Record<string, string> = { expired: "Expired", expiring: "Runs out soon", valid: "In date", none: "No expiry", missing: "Not given" };
const d = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function LinkPsg({ profile, onChange, onClose }: { profile: { id: number; name: string }; onChange: (linked: Linked | null) => void; onClose: () => void }) {
  const [linked, setLinked] = useState<Linked | null | undefined>(undefined);
  const [cands, setCands] = useState<Cand[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback((term = "") => {
    fetch(`/api/staff-profiles/${profile.id}/link?q=${encodeURIComponent(term)}`).then(r => r.json()).then(x => { setLinked(x.linked ?? null); setCands(x.candidates ?? []); }).catch(() => setLinked(null));
  }, [profile.id]);
  useEffect(() => load(), [load]);

  async function send(method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    try {
      const r = await fetch(`/api/staff-profiles/${profile.id}/link`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't work");
      setLinked(x.linked ?? null); onChange(x.linked ?? null);
      if (!x.linked) load();
    } finally { setBusy(false); }
  }

  return (
    <section style={card} className="flex flex-col gap-3" aria-label={`Crew directory link for ${profile.name}`}>
      <div className="flex justify-between gap-3 flex-wrap items-baseline">
        <h2 style={h2}>{profile.name}: crew directory</h2>
        <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={onClose}>Close</button>
      </div>
      {linked === undefined ? <p className="text-sm" style={muted}>Loading…</p> : linked ? (
        <>
          <p className="text-sm m-0">Linked to <strong>{linked.name}</strong> in the crew directory{linked.alsoPsg ? ". They also work for PSG (you won't see PSG's rates or jobs; PSG work shows as Busy)." : ", as TWS only."} {linked.appLogin ? "They have a crew app login." : "No crew app login yet."}</p>
          <div>
            <p style={lbl}>Tickets and insurance (shared with PSG)</p>
            {linked.tickets.length === 0 ? <p className="text-sm m-0" style={muted}>None recorded yet.</p> : (
              <ul className="text-sm m-0 pl-5">{linked.tickets.map(t => <li key={t.title}>{t.title}: <span style={{ color: t.state === "expired" || t.state === "missing" ? "#b91c1c" : t.state === "expiring" ? "#b45309" : undefined }}>{STATE[t.state] ?? t.state}</span>{t.expiresAt ? ` (${d(t.expiresAt)})` : ""}</li>)}</ul>
            )}
          </div>
          <button type="button" disabled={busy} style={{ ...btnLine, alignSelf: "flex-start" }} onClick={async () => { if (await confirmDialog(`Unlink ${profile.name} from the crew directory? Their TWS profile and bookings stay as they are.`, { confirmLabel: "Unlink" })) send("DELETE"); }}>Unlink</button>
        </>
      ) : (
        <>
          <p className="text-sm m-0" style={muted}>If they already work for PSG, link them so they keep one login, one set of tickets and one app. Only names and departments show here.</p>
          <div className="flex gap-2 items-end flex-wrap">
            <div className="flex-1 min-w-[180px]"><label style={lbl} htmlFor={`lk-${profile.id}`}>Search the crew directory</label>
              <input id={`lk-${profile.id}`} style={input} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") load(q); }} placeholder={profile.name} /></div>
            <button type="button" style={btnLine} onClick={() => load(q)}>Search</button>
          </div>
          {cands.length === 0 ? <p className="text-sm m-0" style={muted}>No one matches in the crew directory.</p> : (
            <ul className="m-0 p-0 list-none flex flex-col gap-1">{cands.map(c => (
              <li key={c.id} className="flex justify-between gap-3 flex-wrap items-center text-sm py-1" style={{ borderBottom: "1px solid var(--tws-line)" }}>
                <span><strong>{c.name}</strong> <span style={muted}>{[c.discipline, c.workerType === "crew" ? "PSG crew" : "Freelancer", c.sameEmail ? "same email" : ""].filter(Boolean).join(" · ")}</span></span>
                <button type="button" disabled={busy} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => send("POST", { crewId: c.id })}>Link</button>
              </li>))}</ul>
          )}
          <button type="button" disabled={busy} style={{ ...btnLine, alignSelf: "flex-start" }} onClick={() => send("POST", { add: true })}>New to PSG: add them to the crew directory</button>
        </>
      )}
    </section>
  );
}
