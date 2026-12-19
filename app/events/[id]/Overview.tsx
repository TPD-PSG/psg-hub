"use client";

// Events stage 1.2 (19 Dec 2026): the event Overview from the mock-up — the days from build to de-rig with
// crew and stock clashes, the event's details, "Production managed by PSG", site plans and drawings, and the
// Team box. "Where it's up to" and fee invoices arrive with their own stages.
import { useEffect, useState } from "react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog } from "@/components/Dialogs";
import { clientTypeLabel, typeLabel, teamRowStatus, TEAM_STATUSES, type TeamRole, type TeamStatus } from "@/lib/eventsCore";
import { money, inputStyle } from "../eventUi";
import type { EventData } from "./EventView";
import FeePanel from "./FeePanel";

type Clash = { label: string; from: string; to: string; days: number; pending?: boolean };
type OverviewData = {
  days: { day: string; phase: string }[];
  crewClashes: { name: string; clashes: Clash[] }[];
  stockClashes: { hire: string; product: string; short: number }[];
  siteDocs: { id: number; name: string; folder: string; updatedAt: string }[];
};

const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const PHASE_COLOUR: Record<string, string> = { Build: "var(--nl-warn)", Live: "var(--nl-good)", "De-rig": "var(--nl-text-muted)", Event: "var(--nl-accent)" };

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm" style={{ borderBottom: "1px solid var(--nl-border)" }}>
      <span className="shrink-0" style={{ width: 140, color: "var(--nl-text-muted)" }}>{k}</span><span className="min-w-0">{children || "–"}</span>
    </div>
  );
}

/** The clash line under the week (mock-up): "3 crew clash with … Stock clash: 2 × generator with a rental." */
function clashLine(o: OverviewData) {
  const parts: string[] = [];
  if (o.crewClashes.length) {
    const first = o.crewClashes[0].clashes[0];
    const others = new Set(o.crewClashes.flatMap(c => c.clashes.map(x => x.label)));
    parts.push(`${o.crewClashes.length === 1 ? o.crewClashes[0].name : `${o.crewClashes.length} people`} clash${o.crewClashes.length === 1 ? "es" : ""} with ${others.size === 1 ? first.label : `${others.size} other jobs`} on ${shortDay(first.from)}${first.days > 1 ? ` (${first.days} days)` : ""}.`);
  }
  if (o.stockClashes.length) parts.push(`Stock clash: ${o.stockClashes.map(s => `${s.short} × ${s.product} short on ${s.hire}`).join(", ")}.`);
  return parts.join(" ");
}

export default function Overview({ event, canEdit, canSwitchPm, onChange }: { event: EventData; canEdit: boolean; canSwitchPm: boolean; onChange: (e: EventData) => void }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [editTeam, setEditTeam] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/event-records/${event.id}/overview`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) setData(d); }).catch(() => {});
    return () => { live = false; };
  }, [event.id, event.production.startDate, event.production.endDate, event.liveStart, event.liveEnd]);

  async function setPm(on: boolean) {
    setBusy(true);
    const r = await fetch(`/api/event-records/${event.id}/pm`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "Couldn't change production management");
    onChange(d);
  }

  const p = event.production;
  const place = p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue;
  const clashes = data ? clashLine(data) : "";
  const lead: TeamRole = { role: "Events lead", name: event.eventsLead?.name ?? null, status: event.eventsLead ? "set" : "tbc" };

  return (
    <div className="flex flex-col gap-4">
      {/* The week, build to de-rig */}
      <Panel title="Schedule, build to de-rig" more={{ href: "?section=schedule", label: "Open full schedule" }}>
        {!data ? <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Loading…</p>
          : data.days.length === 0 ? <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Add the build, live and de-rig dates (Edit) to see the days here.</p>
          : (
            <div className="flex gap-2 overflow-x-auto pb-1" role="list" aria-label="Days from build to de-rig">
              {data.days.map(d => (
                <div key={d.day} role="listitem" className="shrink-0 px-3 py-2" style={{ minWidth: 86, background: "var(--nl-panel-raised)", borderTop: `3px solid ${PHASE_COLOUR[d.phase] ?? "var(--nl-border)"}`, border: "1px solid var(--nl-border)" }}>
                  <div className="text-xs" style={{ color: "var(--nl-text-muted)" }}>{dayLabel(d.day)}</div>
                  <div className="text-sm font-semibold">{d.phase}</div>
                </div>
              ))}
            </div>
          )}
        {clashes && (
          <details className="mt-3 text-sm">
            <summary role="alert" style={{ color: "var(--nl-warn)", cursor: "pointer" }}>{clashes}</summary>
            <ul className="mt-2 mb-0 pl-5" style={{ color: "var(--nl-text-muted)" }}>
              {data!.crewClashes.map(c => <li key={c.name}>{c.name}: {c.clashes.map(x => `${x.label} ${shortDay(x.from)}${x.days > 1 ? `–${shortDay(x.to)}` : ""}${x.pending ? " (pencil)" : ""}`).join("; ")}</li>)}
              {data!.stockClashes.map((s, i) => <li key={i}>{s.hire}: {s.short} × {s.product} more than is free on its days</li>)}
            </ul>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--nl-text-muted)" }}>A warning only: nothing is stopped.</p>
          </details>
        )}
      </Panel>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <Panel title="Event">
          <Row k="Client">{[p.bdClient?.name, event.contactName].filter(Boolean).join(" · ")}</Row>
          <Row k="Client type">{clientTypeLabel(event.clientType)}</Row>
          {event.cameFrom && <Row k="Came from"><a href={event.cameFrom.href} className="nl-focus underline">{event.cameFrom.label}</a></Row>}
          {event.bookedVia && <Row k="Booked through">{event.bookedVia}</Row>}
          <Row k="Site">{place}</Row>
          <Row k="Capacity">{event.capacity != null ? `${event.capacity.toLocaleString("en-GB")} a day` : null}</Row>
          <Row k="Budget">{[event.value != null ? money(event.value) : null, event.marginTarget != null ? `margin target ${event.marginTarget}%` : null].filter(Boolean).join(" · ")}</Row>
          <Row k="Template">{event.template ?? typeLabel(event.eventType)}</Row>
          <Row k="Event number">{event.number}</Row>
        </Panel>

        {/* Production management (Toby, 19 Dec: one shared record) */}
        <Panel title="Production management">
          <div className="mb-1">{event.pmManaged ? <Chip tone="good">On</Chip> : <Chip>Off</Chip>}</div>
          <label className="flex items-center gap-2 text-sm py-1.5" style={{ cursor: canSwitchPm ? "pointer" : "default" }}>
            <input type="checkbox" checked={event.pmManaged} disabled={!canSwitchPm || busy} onChange={e => void setPm(e.target.checked)} />
            Production managed by PSG
          </label>
          {event.pmManaged ? (
            <>
              <Row k="Production">{p.name} · in Productions</Row>
              <Row k="Production manager">{p.productionManager}</Row>
              <Row k="PM fee">{p.pmFee != null ? `${money(p.pmFee)} · separate line` : "Set it in Budget"}</Row>
              <div className="mt-3"><Button kind="outline" href={`/productions/${p.id}`}>Open in Productions</Button></div>
            </>
          ) : (
            <p className="text-sm m-0 mt-1" style={{ color: "var(--nl-text-muted)" }}>Ticking this puts the event in Productions as well. Schedule, crew, contacts, budget, H&amp;S and haulage are the same on both sides.</p>
          )}
          {event.pmManaged && <p className="text-xs m-0 mt-2" style={{ color: "var(--nl-text-muted)" }}>Unticking takes it out of Productions again. Nothing is deleted.</p>}
        </Panel>

        <Panel title="Site plans and drawings" more={{ href: "?section=documents", label: "Documents" }}>
          {!data ? <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Loading…</p>
            : data.siteDocs.length === 0 ? <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Put site plans, CAD and the site pack in Documents, in a folder called Site plans, and they show here.</p>
            : data.siteDocs.map(d => <Row key={d.id} k={d.folder}>{d.name} · {new Date(d.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</Row>)}
        </Panel>

        <Panel title="Team">
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Role</th><th className="py-1 font-normal">Who</th><th className="py-1 font-normal">Status</th></tr></thead>
            <tbody>
              {[lead, ...event.teamRoles].map((r, i) => {
                const s = teamRowStatus(r);
                return (
                  <tr key={i} style={{ borderTop: "1px solid var(--nl-border)" }}>
                    <td className="py-1.5 pr-2">{r.role}</td><td className="py-1.5 pr-2">{s.who}</td>
                    <td className="py-1.5"><Chip tone={s.tone === "muted" ? undefined : s.tone}>{s.status}</Chip></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {canEdit && <div className="mt-3"><Button kind="outline" onClick={() => setEditTeam(true)}>Edit team</Button></div>}
        </Panel>

        <FeePanel eventId={event.id} />
      </div>

      {editTeam && <EditTeam event={event} onClose={() => setEditTeam(false)} onSaved={e => { onChange(e); setEditTeam(false); }} />}
    </div>
  );
}

function EditTeam({ event, onClose, onSaved }: { event: EventData; onClose: () => void; onSaved: (e: EventData) => void }) {
  const [rows, setRows] = useState<TeamRole[]>(event.teamRoles);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (i: number, p: Partial<TeamRole>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await fetch(`/api/event-records/${event.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teamRoles: rows }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "Couldn't save");
    onSaved(d);
  }
  return (
    <Modal title="Edit team" onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-3">
        <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>The events lead is set on the event (Edit). For crew, give how many are needed and booked.</p>
        {rows.map((r, i) => (
          <fieldset key={i} className="flex flex-wrap gap-2 items-end m-0 p-0" style={{ border: 0 }}>
            <label className="flex flex-col text-xs gap-1">Role<input style={{ ...inputStyle, width: 150 }} value={r.role} onChange={e => set(i, { role: e.target.value })} /></label>
            {r.needed !== undefined ? (
              <>
                <label className="flex flex-col text-xs gap-1">Booked<input style={{ ...inputStyle, width: 70 }} inputMode="numeric" value={r.booked ?? ""} onChange={e => set(i, { booked: e.target.value === "" ? null : Number(e.target.value) })} /></label>
                <label className="flex flex-col text-xs gap-1">Needed<input style={{ ...inputStyle, width: 70 }} inputMode="numeric" value={r.needed ?? ""} onChange={e => set(i, { needed: e.target.value === "" ? null : Number(e.target.value) })} /></label>
              </>
            ) : (
              <>
                <label className="flex flex-col text-xs gap-1">Who<input style={{ ...inputStyle, width: 160 }} value={r.name ?? ""} onChange={e => set(i, { name: e.target.value })} /></label>
                <label className="flex flex-col text-xs gap-1">Status
                  <select style={inputStyle} value={r.status} onChange={e => set(i, { status: e.target.value as TeamStatus })}>
                    {Object.entries(TEAM_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
              </>
            )}
            <Button kind="outline" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} aria-label={`Remove ${r.role || "this row"}`}>Remove</Button>
          </fieldset>
        ))}
        <div className="flex gap-2">
          <Button kind="outline" onClick={() => setRows(rs => [...rs, { role: "", status: "tbc" }])}>+ Add a person</Button>
          <Button kind="outline" onClick={() => setRows(rs => [...rs, { role: "Crew", status: "tbc", needed: null, booked: null }])}>+ Add crew numbers</Button>
        </div>
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end">
          <Button kind="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save team"}</Button>
        </div>
      </form>
    </Modal>
  );
}
