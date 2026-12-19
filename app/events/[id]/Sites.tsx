"use client";

// Events stage 3.6 (mock-up "Dates and sites"): a roadshow or series, date by date: site, crew booked, status. Each
// date has its own licences (also on Safety and licensing), crew (from crew bookings on that day) and run sheet.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { LICENCE_SUGGESTIONS } from "@/lib/eventsCore";
import { SITE_STATUS, type Tone } from "@/lib/eventSitesCore";
import { inputStyle } from "../eventUi";

type Lic = { id: number; what: string; when: string; show: { label: string; tone: Tone | null } };
type Site = { id: number; day: string; site: string; postcode: string | null; status: string; crewNeeded: number | null; notes: string | null; crew: string; crewShort: boolean; check: { label: string; tone: Tone }; licences: Lic[] };
type Data = { canEdit: boolean; line: string | null; sites: Site[] };
const muted = { color: "var(--nl-text-muted)" } as const;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function SitesPanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}/sites`;
  const [d, setD] = useState<Data | null>(null);
  const [open, setOpen] = useState<number | "new" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setMsg(j.error ?? "Couldn't load the dates"); }).catch(() => null);
  }, [base]);
  async function call(url: string, method: string, body?: unknown): Promise<boolean> {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't save"); return false; }
    if (url.startsWith(base)) setD(j); else await fetch(base).then(x => x.json()).then(setD);
    return true;
  }
  const editing = d && typeof open === "number" ? d.sites.find(s => s.id === open) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Dates and sites">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          {d?.line && <span className="text-sm font-semibold">{d.line}</span>}
          {d?.canEdit && <span className="ml-auto"><Button icon={Plus} onClick={() => setOpen("new")}>Add date or site</Button></span>}
        </div>
        {msg && !open && <p role="alert" className="text-sm m-0 mb-2" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
        {!d ? <p className="text-sm m-0" style={muted}>Loading…</p> : d.sites.length === 0 ? (
          <p className="text-sm m-0" style={muted}>No dates yet. Add each date of the roadshow or series with its site.</p>
        ) : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left">{["Date", "Site", "Crew", "Status"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>{d.sites.map(s => (
              <tr key={s.id} style={{ borderTop: "1px solid var(--nl-border)", opacity: s.status === "cancelled" ? 0.55 : 1 }}>
                <td className="py-2 pr-2 font-semibold whitespace-nowrap">{day(s.day)}</td>
                <td className="py-2 pr-2">
                  {d.canEdit ? <button type="button" className="nl-focus text-left" style={{ background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer", fontWeight: 600 }} onClick={() => setOpen(s.id)}>{s.site}</button> : <span className="font-semibold">{s.site}</span>}
                  <div className="text-xs" style={muted}>{[s.postcode, s.licences.length ? `${s.licences.length} licence${s.licences.length === 1 ? "" : "s"}` : null, s.notes].filter(Boolean).join(" · ")}</div>
                </td>
                <td className="py-2 pr-2" style={s.crewShort ? { color: "var(--nl-warn)", fontWeight: 600 } : undefined}>{s.crew}</td>
                <td className="py-2 pr-2">{s.check.tone === "plain" ? <Chip>{s.check.label}</Chip> : <Chip tone={s.check.tone}>{s.check.label}</Chip>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <p className="text-xs m-0 mt-3" style={muted}>
          For roadshows and event series, like tour stops on a production. Each date has its own licences (also on <Link href={`/events/${eventId}?section=safety`} style={{ color: "var(--nl-accent)" }}>Safety and licensing</Link>), crew (from crew bookings on that day) and run sheet (in <Link href={`/events/${eventId}?section=onday`} style={{ color: "var(--nl-accent)" }}>Run sheets and on the day</Link>, named by the site).
        </p>
      </Panel>
      <Panel title="Copy an event">
        <p className="text-sm m-0 mb-2">Copy this event to new dates: it brings across suppliers, budget, site plans, contacts, checklist and templates, and leaves behind bookings, POs, funds, guests and invoices.</p>
        <Link href={`/events?copy=${eventId}`}><Button kind="outline">Copy this event</Button></Link>
      </Panel>
      {open && d && (
        <SiteModal site={editing} msg={msg} onClose={() => { setOpen(null); setMsg(null); }}
          onSave={async b => { if (await call(open === "new" ? base : `${base}/${open}`, open === "new" ? "POST" : "PUT", b)) setOpen(null); }}
          onDelete={editing ? async () => { if (window.confirm(`Take ${editing.site} off? Its licences stay on Safety and licensing.`) && (await call(`${base}/${editing.id}`, "DELETE"))) setOpen(null); } : undefined}
          onLicence={editing ? b => call(`/api/event-records/${eventId}/safety/licences`, "POST", { ...b, siteId: editing.id, dateKind: "by" }) : undefined} />
      )}
    </div>
  );
}

function SiteModal({ site: s, msg, onClose, onSave, onDelete, onLicence }: { site: Site | null; msg: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void; onLicence?: (b: { what: string; date: string | null }) => Promise<boolean> }) {
  const [f, setF] = useState({ day: s?.day ?? "", site: s?.site ?? "", postcode: s?.postcode ?? "", status: s?.status ?? "pencilled", crewNeeded: s?.crewNeeded != null ? String(s.crewNeeded) : "", notes: s?.notes ?? "" });
  const [lic, setLic] = useState({ what: "", date: "" });
  return (
    <Modal title={s ? `${s.site}, ${day(s.day)}` : "Add a date or site"} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, crewNeeded: f.crewNeeded === "" ? null : Number(f.crewNeeded) }); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 2fr" }}>
          <label className="flex flex-col text-xs gap-1">Date<input type="date" style={inputStyle} value={f.day} onChange={e => setF({ ...f, day: e.target.value })} required /></label>
          <label className="flex flex-col text-xs gap-1">Site<input style={inputStyle} value={f.site} onChange={e => setF({ ...f, site: e.target.value })} placeholder="Town park" required /></label>
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Postcode<input style={inputStyle} value={f.postcode} onChange={e => setF({ ...f, postcode: e.target.value.toUpperCase() })} /></label>
          <label className="flex flex-col text-xs gap-1">Status<select style={inputStyle} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{Object.entries(SITE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
          <label className="flex flex-col text-xs gap-1">Crew needed<input type="number" min={0} max={500} style={inputStyle} value={f.crewNeeded} onChange={e => setF({ ...f, crewNeeded: e.target.value })} /></label>
        </div>
        <label className="flex flex-col text-xs gap-1">Notes<textarea rows={2} style={inputStyle} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        {msg && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
        <div className="flex gap-2 justify-end">{onDelete && <Button kind="outline" onClick={onDelete}>Take off</Button>}<Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
      {s && onLicence && (
        <div className="nl-scope flex flex-col gap-2 mt-4 pt-3" style={{ borderTop: "1px solid var(--nl-border)" }}>
          <h3 className="nl-caps m-0">Licences for this site</h3>
          {s.licences.length === 0 ? <p className="text-sm m-0" style={muted}>None yet.</p> : s.licences.map(l => (
            <div key={l.id} className="flex items-center gap-2 text-sm"><span className="font-semibold">{l.what}</span><span className="text-xs" style={muted}>{l.when}</span><span className="ml-auto">{l.show.tone ? <Chip tone={l.show.tone === "plain" ? undefined : l.show.tone}>{l.show.label}</Chip> : <Chip>{l.show.label}</Chip>}</span></div>
          ))}
          <form className="flex flex-wrap gap-2 items-end" onSubmit={async e => { e.preventDefault(); if (await onLicence({ what: lic.what, date: lic.date || null })) setLic({ what: "", date: "" }); }}>
            <label className="flex flex-col text-xs gap-1" style={{ flex: "2 1 160px" }}>Licence or date<input list="site-licence-kinds" style={inputStyle} value={lic.what} onChange={e => setLic({ ...lic, what: e.target.value })} required /><datalist id="site-licence-kinds">{LICENCE_SUGGESTIONS.map(k => <option key={k} value={k} />)}</datalist></label>
            <label className="flex flex-col text-xs gap-1" style={{ flex: "1 1 120px" }}>Needed by<input type="date" style={inputStyle} value={lic.date} onChange={e => setLic({ ...lic, date: e.target.value })} /></label>
            <Button type="submit" kind="outline" icon={Plus}>Add licence</Button>
          </form>
          <p className="text-xs m-0" style={muted}>Change a licence&apos;s status on Safety and licensing.</p>
        </div>
      )}
    </Modal>
  );
}
