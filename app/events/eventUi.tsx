"use client";

// Events (stage 1.1, 19 Dec 2026): pieces the All events page and an event's page share — the event form
// (New event and Edit), the status chip and money.
import { useEffect, useState } from "react";
import { Chip } from "@/components/nl";
import { EVENT_TYPES, EVENT_STATUSES, CLIENT_TYPES, statusLabel } from "@/lib/eventsCore";

export type EventForm = {
  name: string; eventType: string; status: string; clientId: string; clientType: string; contactName: string; bookedVia: string;
  venueId: string; site: string; buildStart: string; liveStart: string; liveEnd: string; derigEnd: string;
  capacity: string; value: string; marginTarget: string; eventsLeadId: string;
};
export const BLANK_EVENT: EventForm = {
  name: "", eventType: "outdoor", status: "pencilled", clientId: "", clientType: "business", contactName: "", bookedVia: "",
  venueId: "", site: "", buildStart: "", liveStart: "", liveEnd: "", derigEnd: "", capacity: "", value: "", marginTarget: "", eventsLeadId: "",
};

export function money(n: number | null | undefined) {
  if (n == null) return "–";
  return n.toLocaleString("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
}

export function StatusChip({ status }: { status: string }) {
  const tone = status === "confirmed" || status === "live" ? "good" : status === "cancelled" ? "bad" : status === "pencilled" ? "warn" : undefined;
  return <Chip tone={tone}>{statusLabel(status)}</Chip>;
}

type Lists = { clients: { id: number; name: string }[]; venues: { id: number; name: string; city?: string | null }[]; people: { id: number; name: string }[] };

/** Clients, venues and people for the form. */
export function useEventLists(): Lists {
  const [lists, setLists] = useState<Lists>({ clients: [], venues: [], people: [] });
  useEffect(() => {
    const get = (url: string) => fetch(url).then(r => (r.ok ? r.json() : [])).then(d => (Array.isArray(d) ? d : [])).catch(() => []);
    Promise.all([get("/api/clients"), get("/api/venues?list=1"), get("/api/users?staff=1")]).then(([clients, venues, people]) => setLists({ clients, venues, people }));
  }, []);
  return lists;
}

const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 13, fontWeight: 600 };
export const inputStyle: React.CSSProperties = { minHeight: 40, padding: "0 10px", background: "var(--nl-panel)", color: "var(--nl-text)", border: "1px solid var(--nl-border)", font: "500 14px var(--nl-font)" };
const input = inputStyle;

function F({ text, children, wide = false }: { text: string; children: React.ReactNode; wide?: boolean }) {
  return <label style={{ ...label, gridColumn: wide ? "1 / -1" : undefined }}><span>{text}</span>{children}</label>;
}

export function EventFields({ form, set, lists, showStatus = false }: { form: EventForm; set: (p: Partial<EventForm>) => void; lists: Lists; showStatus?: boolean }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
      <F text="Event name *" wide><input required style={input} value={form.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Summer Festival" /></F>
      <F text="Type of event">
        <select style={input} value={form.eventType} onChange={e => set({ eventType: e.target.value })}>
          {EVENT_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </F>
      {showStatus && (
        <F text="Status">
          <select style={input} value={form.status} onChange={e => set({ status: e.target.value })}>
            {EVENT_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </F>
      )}
      <F text="Client">
        <select style={input} value={form.clientId} onChange={e => set({ clientId: e.target.value })}>
          <option value="">— None yet —</option>
          {lists.clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </F>
      <F text="Client type">
        <select style={input} value={form.clientType} onChange={e => set({ clientType: e.target.value })}>
          {CLIENT_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </F>
      <F text="Client contact"><input style={input} value={form.contactName} onChange={e => set({ contactName: e.target.value })} placeholder="Who we deal with" /></F>
      <F text="Booked through (venue or planner)"><input style={input} value={form.bookedVia} onChange={e => set({ bookedVia: e.target.value })} placeholder="Leave blank if booked direct" /></F>
      <F text="Venue (from the Hub's venues)">
        <select style={input} value={form.venueId} onChange={e => set({ venueId: e.target.value })}>
          <option value="">— Not a listed venue —</option>
          {lists.venues.map(v => <option key={v.id} value={v.id}>{v.name}{v.city ? `, ${v.city}` : ""}</option>)}
        </select>
      </F>
      <F text="Site (park, showground, hotel…)"><input style={input} value={form.site} onChange={e => set({ site: e.target.value })} placeholder="e.g. Victoria Park, Hanley" /></F>
      <F text="Build starts"><input type="date" style={input} value={form.buildStart} onChange={e => set({ buildStart: e.target.value })} /></F>
      <F text="Live from"><input type="date" style={input} value={form.liveStart} onChange={e => set({ liveStart: e.target.value })} /></F>
      <F text="Live to"><input type="date" style={input} value={form.liveEnd} onChange={e => set({ liveEnd: e.target.value })} /></F>
      <F text="De-rig ends"><input type="date" style={input} value={form.derigEnd} onChange={e => set({ derigEnd: e.target.value })} /></F>
      <F text="Capacity (a day)"><input inputMode="numeric" style={input} value={form.capacity} onChange={e => set({ capacity: e.target.value.replace(/[^\d]/g, "") })} /></F>
      <F text="Value to PSG (£)"><input inputMode="decimal" style={input} value={form.value} onChange={e => set({ value: e.target.value.replace(/[^\d.]/g, "") })} /></F>
      <F text="Margin target (%)"><input inputMode="decimal" style={input} value={form.marginTarget} onChange={e => set({ marginTarget: e.target.value.replace(/[^\d.]/g, "") })} /></F>
      <F text="Events lead">
        <select style={input} value={form.eventsLeadId} onChange={e => set({ eventsLeadId: e.target.value })}>
          <option value="">— Pick later —</option>
          {lists.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </F>
    </div>
  );
}

/** The form as the API reads it. */
export function eventBody(f: EventForm) {
  return { ...f, clientId: f.clientId || null, venueId: f.venueId || null, eventsLeadId: f.eventsLeadId || null, clientType: f.clientType || null };
}
