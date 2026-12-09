"use client";
// Phone apps stage 4 (9 Dec 2026): on a show's Crew tab, who can see the show in the PSG Hub app. Freelancers
// who accept a place on the show's crew booking are asked about here (Give access / Not this time); anyone
// with a login can be added by hand. Access ends a week after the get-out. Also: which venue documents they see.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";

type Row = { id: number; status: "asked" | "given" | "denied" | "removed"; source: string; askedAt: string; decidedAt: string | null; decidedBy: string | null; crew: { id: number; name: string; workerType: string; discipline: string | null } };
type View = {
  endsOn: string | null; getOut: string | null; rows: Row[];
  booked: { id: number; name: string; discipline: string | null }[];
  people: { id: number; name: string; workerType: string; discipline: string | null }[];
  venueDocs: { id: number; name: string; kind: string; venue: string; chosen: boolean }[];
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const dayWords = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "");

export default function ShowCrewAppPanel({ productionId, canEdit }: { productionId: number; canEdit: boolean }) {
  const [v, setV] = useState<View | null>(null);
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => fetch(`/api/productions/${productionId}/crew-app`).then(r => (r.ok ? r.json() : null)).then(setV).catch(() => {}), [productionId]);
  useEffect(() => { load(); }, [load]);

  async function send(body: object) {
    setBusy(true);
    const r = await fetch(`/api/productions/${productionId}/crew-app`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) await alertDialog((await r.json().catch(() => null))?.error ?? "That didn't save. Try again.");
    await load();
  }
  const decide = (crewId: number, status: "given" | "denied" | "removed", byHand = false) => send({ crewId, status, byHand });

  if (!v) return null;
  const asked = v.rows.filter(r => r.status === "asked");
  const given = v.rows.filter(r => r.status === "given");
  const other = v.rows.filter(r => r.status === "denied" || r.status === "removed");
  const btn = "text-xs px-3 py-1.5 rounded font-semibold disabled:opacity-50";

  return (
    <div id="crew-app" className="rounded-lg border p-4 space-y-4" style={card}>
      <div>
        <h3 className="text-sm font-semibold text-white">Crew app: who can see this show</h3>
        <p className="text-xs mt-1" style={muted}>
          People you give access to see this show in the PSG Hub app: venue info, the CDM toolbox talk, H&S documents to read and sign
          (ticked on the H&S tab), task lists shared with crew, and they can report an incident.{" "}
          {v.endsOn ? `Access ends ${dayWords(v.endsOn)}, a week after the get-out.` : "Access ends a week after the get-out (no end date set yet)."}
        </p>
      </div>

      {(asked.length > 0 || v.booked.length > 0) && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest" style={muted}>Waiting for you</p>
          {[...asked.map(r => ({ id: r.crew.id, name: r.crew.name, sub: `accepted a place · asked ${dayWords(r.askedAt)}` })), ...v.booked.map(b => ({ id: b.id, name: b.name, sub: "booked on this show's crew" }))].map(p => (
            <div key={p.id} className="flex items-center gap-3 flex-wrap rounded border px-3 py-2" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white">Give {p.name} access to this show?</p>
                <p className="text-xs" style={muted}>{p.sub}</p>
              </div>
              {canEdit && <>
                <button disabled={busy} onClick={() => decide(p.id, "given")} className={btn} style={{ backgroundColor: "var(--psg-blue)", color: "white" }}>Give access</button>
                <button disabled={busy} onClick={() => decide(p.id, "denied")} className={`${btn} border`} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Not this time</button>
              </>}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-widest" style={muted}>Can see it ({given.length})</p>
        {given.length === 0 && <p className="text-xs" style={muted}>Nobody yet.</p>}
        {given.map(r => (
          <div key={r.id} className="flex items-center gap-3 text-sm">
            <span className="text-white flex-1">{r.crew.name} <span className="text-xs" style={muted}>· {r.crew.discipline ?? r.crew.workerType}{r.source === "by_hand" ? " · added by hand" : ""}{r.decidedBy ? ` · by ${r.decidedBy}` : ""}</span></span>
            {canEdit && <button disabled={busy} onClick={async () => { if (await confirmDialog(`Take ${r.crew.name}'s access away? The show goes from their app.`)) decide(r.crew.id, "removed"); }} className="text-xs" style={muted}>Take away</button>}
          </div>
        ))}
      </div>

      {other.length > 0 && (
        <details>
          <summary className="text-xs cursor-pointer" style={muted}>Not this time or taken away ({other.length})</summary>
          <div className="mt-2 space-y-1">
            {other.map(r => (
              <div key={r.id} className="flex items-center gap-3 text-sm">
                <span className="flex-1" style={muted}>{r.crew.name} · {r.status === "denied" ? "not this time" : "taken away"}{r.decidedAt ? ` ${dayWords(r.decidedAt)}` : ""}</span>
                {canEdit && <button disabled={busy} onClick={() => decide(r.crew.id, "given")} className="text-xs" style={{ color: "var(--psg-blue)" }}>Give access</button>}
              </div>
            ))}
          </div>
        </details>
      )}

      {canEdit && (
        <div className="flex items-center gap-2 flex-wrap">
          <select value={adding} onChange={e => setAdding(e.target.value)} className="text-sm px-2 py-1.5 rounded border text-white" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}>
            <option value="">Add someone by hand…</option>
            {v.people.map(p => <option key={p.id} value={p.id}>{p.name}{p.discipline ? ` (${p.discipline})` : ""}</option>)}
          </select>
          <button disabled={!adding || busy} onClick={async () => { await decide(Number(adding), "given", true); setAdding(""); }} className={btn} style={{ backgroundColor: "var(--psg-blue)", color: "white" }}>Give access</button>
          <span className="text-xs" style={muted}>Only people with a login for the app are listed.</span>
        </div>
      )}

      {v.venueDocs.length > 0 && (
        <details>
          <summary className="text-xs cursor-pointer" style={muted}>Venue documents crew see ({v.venueDocs.filter(d => d.chosen).length} of {v.venueDocs.length})</summary>
          <div className="mt-2 space-y-1">
            {v.venueDocs.map(d => (
              <label key={d.id} className="flex items-center gap-2 text-sm text-white">
                <input type="checkbox" disabled={!canEdit || busy} checked={d.chosen} onChange={e => send({ venueDocId: d.id, chosen: e.target.checked })} />
                <span className="flex-1 min-w-0 truncate">{d.name}</span>
                <span className="text-xs" style={muted}>{d.venue}</span>
              </label>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
