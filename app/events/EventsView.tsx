"use client";

// Events (stage 1.1, 19 Dec 2026, mock-up 1 "All events"): the year's figures, the list filtered by type, and
// Coming up month by month. New event opens the event form; the event opens on its Overview.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Plus, Trophy } from "lucide-react";
import { Button, Chip, EmptyState, StatTile } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { TYPE_GROUPS, typeGroup, typeShort, shortDates } from "@/lib/eventsCore";
import { BLANK_EVENT, EventFields, StatusChip, eventBody, money, inputStyle, useEventLists, type EventForm } from "./eventUi";

export type ListEvent = {
  id: number; number: string | null; name: string; color: string | null; eventType: string; status: string; place: string | null; bookedVia: string | null;
  client: string | null; build: string | null; liveStart: string | null; liveEnd: string | null; derig: string | null; value: number | null; pmManaged: boolean; feeDue?: { stage: string; amount: number; text: string } | null;
};
export type ListData = {
  year: number; events: ListEvent[];
  figures: { confirmed: number; revenue: number; target: number | null; pipeline: number; pipelineCount: number };
  months: { month: string; items: { id: number; name: string; color: string | null; build: string | null; liveStart: string | null; liveEnd: string | null }[] }[];
};

const day = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", timeZone: "Europe/London" }) : "");

export default function EventsView({ initial, canCreate, canDashboard = false }: { initial: ListData; canCreate: boolean; canDashboard?: boolean }) {
  const router = useRouter();
  const [filter, setFilter] = useState<string>("all");
  const [adding, setAdding] = useState(false);
  const [fromWon, setFromWon] = useState(false);
  const [won, setWon] = useState<WonPick | null>(null);
  const [copying, setCopying] = useState(false);
  const [copyFrom, setCopyFrom] = useState("");
  // Stage 3.6: "Copy this event" on an event's Dates and sites opens the copy box with it picked
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("copy");
    if (canCreate && id && /^\d+$/.test(id)) queueMicrotask(() => { setCopyFrom(id); setCopying(true); });
  }, [canCreate]);
  const { year, events, figures, months } = initial;
  const shown = events.filter(e => filter === "all" || typeGroup(e.eventType) === filter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>Events</h1>
          <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>Outdoor and festivals, conferences, awards and dinners, exhibition stands, private and charity events</p>
        </div>
        {!canCreate && canDashboard && <div className="ml-auto"><Button kind="outline" href="/events/dashboard">Dashboard</Button></div>}
        {canCreate && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button kind="outline" href="/events/dashboard">Dashboard</Button>
            <Button kind="outline" href="/events/enquiries">Enquiries</Button>
            <Button kind="outline" href="/events/proposals">Proposals</Button>
            <Button kind="outline" href="/events/suppliers">Suppliers</Button>
            <Button kind="outline" href="/events/setup">Set up</Button>
            <Button kind="outline" icon={Copy} onClick={() => setCopying(true)}>Copy an event</Button>
            <Button kind="outline" icon={Trophy} onClick={() => setFromWon(true)}>New from a won quote</Button>
            <Button icon={Plus} onClick={() => setAdding(true)}>New event</Button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 text-sm" aria-label="Year">
        <Link href={`/events?year=${year - 1}`} className="nl-focus px-2" aria-label={`${year - 1}`}>‹</Link>
        <strong>{year}</strong>
        <Link href={`/events?year=${year + 1}`} className="nl-focus px-2" aria-label={`${year + 1}`}>›</Link>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <StatTile label="Events confirmed" value={figures.confirmed} line={`${year} so far`} />
        <StatTile label="Events revenue" value={money(figures.revenue)} line={figures.target != null ? `target ${money(figures.target)}` : "target not set yet"} />
        <StatTile label="Pipeline" value={money(figures.pipeline)} line={`${figures.pipelineCount} pencilled`} />
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Event type">
        {[{ key: "all", label: "All" }, ...TYPE_GROUPS].map(g => (
          <button key={g.key} type="button" role="tab" aria-selected={filter === g.key} onClick={() => setFilter(g.key)} className="nl-focus px-3 py-1.5 text-sm font-semibold"
            style={{ background: filter === g.key ? "var(--nl-panel-active)" : "transparent", border: "1px solid var(--nl-border)", color: filter === g.key ? "var(--nl-text)" : "var(--nl-text-muted)" }}>
            {g.label}
          </button>
        ))}
      </div>

      <div className="nl-panel overflow-x-auto">
        {shown.length === 0 ? (
          <EmptyState title={events.length ? "No events of this type" : "No events yet"} line={canCreate ? "New event sets one up; it shows here with its dates and status." : "Events you're on the team for will show here."}
            action={canCreate && !events.length ? <Button icon={Plus} onClick={() => setAdding(true)}>New event</Button> : undefined} />
        ) : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 720 }}>
            <thead>
              <tr className="nl-caps" style={{ textAlign: "left" }}>
                {["Event", "Type and place", "Dates", "Value", "Status"].map(h => <th key={h} className="px-4 py-2.5 font-semibold" style={{ borderBottom: "1px solid var(--nl-border)" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map(e => (
                <tr key={e.id} onClick={() => router.push(`/events/${e.id}`)} style={{ cursor: "pointer", borderBottom: "1px solid var(--nl-border)" }}>
                  <td className="px-4 py-3">
                    <Link href={`/events/${e.id}`} className="font-semibold nl-focus flex items-center gap-2" style={{ color: "var(--nl-text)" }} onClick={ev => ev.stopPropagation()}>
                      <span className="nl-dot" style={{ background: e.color ?? "var(--nl-border)" }} aria-hidden="true" />{e.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3" style={{ color: "var(--nl-text-muted)" }}>{typeShort(e.eventType)}{e.place ? ` · ${e.place}` : ""}{e.bookedVia ? `, via ${e.bookedVia}` : ""}</td>
                  <td className="px-4 py-3">{shortDates(e.liveStart, e.liveEnd, e.build)}</td>
                  <td className="px-4 py-3">{money(e.value)}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap items-center gap-1"><StatusChip status={e.status} />{e.feeDue && <span title={e.feeDue.text}><Chip tone={e.feeDue.stage === "soon" ? "warn" : "bad"}>Fee due</Chip></span>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <section className="nl-panel" aria-label="Coming up">
        <h2 className="nl-caps m-0 px-4 pt-3.5 pb-2.5">Coming up</h2>
        <div className="grid gap-px px-4 pb-4" style={{ gridTemplateColumns: "repeat(7, minmax(110px, 1fr))", overflowX: "auto" }}>
          {months.map(m => (
            <div key={m.month} className="flex flex-col gap-1.5 p-2" style={{ background: "var(--nl-bg)", minHeight: 80 }}>
              <span className="nl-caps">{new Date(m.month + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</span>
              {m.items.length === 0 ? <span className="text-xs" style={{ color: "var(--nl-text-muted)" }}>—</span> : m.items.map(i => (
                <Link key={i.id} href={`/events/${i.id}`} className="text-xs font-semibold nl-focus px-1.5 py-1" style={{ borderLeft: `3px solid ${i.color ?? "var(--nl-accent)"}`, color: "var(--nl-text)", background: "var(--nl-panel)" }}>
                  {i.name}<br /><span style={{ color: "var(--nl-text-muted)", fontWeight: 500 }}>{i.build && i.liveStart && i.build !== i.liveStart ? `build ${day(i.build)} · ` : ""}{i.liveStart ? `live ${day(i.liveStart)}${i.liveEnd && i.liveEnd !== i.liveStart ? `–${day(i.liveEnd)}` : ""}` : day(i.build)}</span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </section>

      {adding && <NewEvent onClose={() => setAdding(false)} onMade={id => router.push(`/events/${id}`)} />}
      {fromWon && <PickWon onClose={() => setFromWon(false)} onPick={w => { setFromWon(false); setWon(w); }} />}
      {won && <NewEvent from={won} onClose={() => setWon(null)} onMade={id => router.push(`/events/${id}`)} />}
      {copying && <CopyEvent year={year} start={copyFrom} onClose={() => setCopying(false)} onMade={id => router.push(`/events/${id}`)} />}
    </div>
  );
}

/** What "New from a won quote" picked: a won Events quote or a won tender, and what it fills in. */
type WonPick = { kind: "quote" | "tender"; id: number; label: string; prefill: Partial<EventForm> };
type Sources = {
  quotes: { id: number; number: string; title: string; value: number; decidedAt: string | null; client: { id: number; name: string } | null }[];
  tenders: { id: number; title: string; buyer: string | null; value: number | null; resultAt: string | null; contractStart: string | null }[];
};

/** Events stage 1.4: pick the won quote (Events type) or won tender to make an event from. */
function PickWon({ onClose, onPick }: { onClose: () => void; onPick: (w: WonPick) => void }) {
  const [src, setSrc] = useState<Sources | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/event-records/sources").then(async r => { const d = await r.json().catch(() => ({})); if (r.ok) setSrc(d); else setError(d.error ?? "Couldn't load the won quotes"); }).catch(() => setError("Couldn't load the won quotes"));
  }, []);
  const row = (key: string, title: string, sub: string, value: number | null, pick: () => void) => (
    <button key={key} type="button" onClick={pick} className="nl-focus w-full text-left flex items-center gap-3 px-3 py-2" style={{ background: "none", border: 0, borderTop: "1px solid var(--nl-border)", color: "var(--nl-text)", cursor: "pointer" }}>
      <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="block text-xs" style={{ color: "var(--nl-text-muted)" }}>{sub}</span></span>
      <span className="text-sm tabular-nums">{money(value)}</span>
    </button>
  );
  return (
    <Modal title="New from a won quote" onClose={onClose}>
      <div className="nl-scope flex flex-col gap-4">
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        {!src && !error && <p className="text-sm m-0">Loading…</p>}
        {src && (
          <>
            <section aria-label="Won quotes">
              <h2 className="nl-caps m-0 mb-1">Won quotes</h2>
              {src.quotes.length ? src.quotes.map(q => row(`q${q.id}`, q.title, [q.number, q.client?.name].filter(Boolean).join(" · "), q.value,
                () => onPick({ kind: "quote", id: q.id, label: `quote ${q.number}`, prefill: { name: q.title, clientId: q.client ? String(q.client.id) : "", value: String(q.value), status: "confirmed" } })))
                : <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>No won Events quotes waiting. A quote shows here once its type is Events and it&apos;s accepted.</p>}
            </section>
            <section aria-label="Won tenders">
              <h2 className="nl-caps m-0 mb-1">Won tenders</h2>
              {src.tenders.length ? src.tenders.map(t => row(`t${t.id}`, t.title, t.buyer ?? "Tender", t.value,
                () => onPick({ kind: "tender", id: t.id, label: "the tender", prefill: { name: t.title, contactName: t.buyer ?? "", bookedVia: "Tender", value: t.value != null ? String(t.value) : "", status: "confirmed", liveStart: t.contractStart?.slice(0, 10) ?? "" } })))
                : <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>No won tenders waiting.</p>}
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Events stage 1.4: Copy an event to new dates (mock-up). */
function CopyEvent({ year, start = "", onClose, onMade }: { year: number; start?: string; onClose: () => void; onMade: (id: number) => void }) {
  const [events, setEvents] = useState<ListEvent[] | null>(null);
  const [from, setFrom] = useState(start);
  const [f, setF] = useState({ name: "", buildStart: "", liveStart: "", liveEnd: "", derigEnd: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // This year's events and last year's (the usual one to copy)
    Promise.all([year, year - 1].map(y => fetch(`/api/event-records?year=${y}`).then(r => (r.ok ? r.json() : { events: [] }))))
      .then(ls => setEvents([...new Map(ls.flatMap((l: ListData) => l.events).map(x => [x.id, x] as const)).values()])).catch(() => setEvents([])); // an event can be in both years' lists
  }, [year]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!from) return setError("Choose the event to copy");
    setBusy(true); setError("");
    const r = await fetch(`/api/event-records/${from}/copy`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "Couldn't copy the event");
    onMade(d.id);
  }
  const src = events?.find(x => String(x.id) === from);
  const field = (k: keyof typeof f, label: string, type = "date") => (
    <label className="flex flex-col text-xs gap-1">{label}<input type={type} style={inputStyle} value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} placeholder={k === "name" && src ? `${src.name} (copy)` : undefined} /></label>
  );
  return (
    <Modal title="Copy an event" onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-3">
        <label className="flex flex-col text-xs gap-1">Copy from
          <select style={inputStyle} value={from} onChange={e => setFrom(e.target.value)} disabled={!events}>
            <option value="">{events ? "Choose an event" : "Loading…"}</option>
            {events?.map(x => <option key={x.id} value={x.id}>{x.name}{x.liveStart ? ` · ${shortDates(x.liveStart, x.liveEnd)} ${new Date(x.liveStart).getUTCFullYear()}` : ""}</option>)}
          </select>
        </label>
        {field("name", "Name for the copy", "text")}
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
          {field("buildStart", "Build starts")}{field("liveStart", "Live from")}{field("liveEnd", "Live to")}{field("derigEnd", "De-rig to")}
        </div>
        <div className="text-sm" style={{ color: "var(--nl-text-muted)" }}>
          <p className="m-0"><b style={{ color: "var(--nl-text)" }}>Brings across:</b> its details, budget lines, contacts, site plans and team roles.</p>
          <p className="m-0"><b style={{ color: "var(--nl-text)" }}>Leaves behind:</b> bookings, POs, funds, guests, fees and invoices.</p>
        </div>
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end">
          <Button kind="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Copying…" : "Create the copy"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function NewEvent({ from, onClose, onMade }: { from?: WonPick; onClose: () => void; onMade: (id: number) => void }) {
  const lists = useEventLists();
  const [form, setForm] = useState<EventForm>({ ...BLANK_EVENT, ...from?.prefill });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const src = from ? { [from.kind === "quote" ? "fromQuoteId" : "fromTenderId"]: from.id } : {};
    const r = await fetch("/api/event-records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...eventBody(form), ...src }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "Couldn't set up the event");
    onMade(d.id);
  }
  return (
    <Modal title={from ? `New event from ${from.label}` : "New event"} onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-4">
        {from?.kind === "quote" && <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Its client and value come from the quote, and its sections become the event&apos;s budget lines at cost.</p>}
        <EventFields form={form} set={p => setForm(f => ({ ...f, ...p }))} lists={lists} />
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end">
          <Button kind="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Setting up…" : "Set up event"}</Button>
        </div>
      </form>
    </Modal>
  );
}
