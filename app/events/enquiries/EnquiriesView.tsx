"use client";

// Events › Enquiries (stage 2.6, mock-up "Enquiries and venue holds"): enquiries from the website and the team, each
// with its draft quote, and venue holds with when they end. Opening an enquiry marks it seen.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { EVENT_TYPES, HOLD_STATUS } from "@/lib/eventsCore";
import { inputStyle } from "../eventUi";

type Tone = "good" | "warn" | "bad" | null;
type Enquiry = { id: number; source: string; name: string; organisation: string | null; email: string | null; phone: string | null; eventType: string | null; guests: number | null; message: string | null; eventDate: string | null; whenText: string | null; when: string | null; line: string; quote: { id: number; number: string; status: string; link: string } | null; eventRecordId: number | null; status: { label: string; tone: Tone }; open: boolean; createdAt: string };
type Hold = { id: number; venueId: number | null; venueName: string; forWhat: string; heldDate: string | null; expiresAt: string | null; status: string; notes: string | null; ends: { label: string; tone: Tone; days: number | null } };
export type Enquiries = { enquiries: Enquiry[]; holds: Hold[]; counts: { open: number; fresh: number; endingSoon: number }; canEdit: boolean };

const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const field = { ...inputStyle, width: "100%", boxSizing: "border-box" } as const;
const tone = (t: Tone) => t ?? undefined;

export default function EnquiriesView({ initial }: { initial: Enquiries }) {
  const [d, setD] = useState(initial);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<Enquiry | null>(null);
  const [adding, setAdding] = useState(false);
  const [hold, setHold] = useState<Hold | "new" | null>(null);
  const [error, setError] = useState("");
  async function send(url: string, method: string, body?: unknown) {
    setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "That didn't save"); return null; }
    setD(j); return j as Enquiries;
  }
  function openEnquiry(e: Enquiry) {
    setOpen(e);
    if (e.status.label === "New") void send(`/api/event-records/enquiries/${e.id}`, "PUT", { action: "seen" });
  }
  const list = showAll ? d.enquiries : d.enquiries.filter(e => e.open);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <Link href="/events" className="nl-focus text-sm" style={muted}>← Events</Link>
          <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>Enquiries and quotes</h1>
          <p className="m-0 text-sm" style={muted}>New events work, from the website and the team</p>
        </div>
        {d.canEdit && <div className="ml-auto flex flex-wrap gap-2"><Button kind="outline" onClick={() => setHold("new")}>Hold a venue</Button><Button icon={Plus} onClick={() => setAdding(true)}>New enquiry</Button></div>}
      </div>
      {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}

      <Panel title={showAll ? "All enquiries" : "New enquiries"}>
        <p className="text-sm m-0 mb-2" style={muted}>From the PSG website and the team</p>
        {list.length === 0 ? <p className="text-sm m-0" style={muted}>{showAll ? "No enquiries yet." : "Nothing open. New website enquiries show here."}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 560 }}>
              <thead><tr className="nl-caps text-left">{["From", "Event", "When", "Status"].map(h => <th key={h} className="py-1 pr-3 font-normal">{h}</th>)}</tr></thead>
              <tbody>{list.map(e => (
                <tr key={e.id} style={{ ...line, cursor: "pointer" }} onClick={() => openEnquiry(e)}>
                  <td className="py-2 pr-3"><button type="button" className="nl-focus text-left font-semibold" style={{ background: "none", border: 0, padding: 0, color: "inherit", cursor: "pointer" }} onClick={ev => { ev.stopPropagation(); openEnquiry(e); }}>{e.organisation ?? e.name}</button>{e.source === "website" && <span className="text-xs" style={muted}> · website</span>}</td>
                  <td className="py-2 pr-3">{e.line}</td>
                  <td className="py-2 pr-3">{e.when ?? "–"}</td>
                  <td className="py-2"><Chip tone={tone(e.status.tone)}>{e.status.label}</Chip></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 mt-3">
          <p className="text-xs m-0 flex-1" style={muted}>Website enquiries land as draft quotes, like Rentals.</p>
          <button type="button" className="nl-focus text-xs" style={{ ...muted, background: "none", border: 0, textDecoration: "underline", cursor: "pointer" }} onClick={() => setShowAll(!showAll)}>{showAll ? "Only open ones" : "Show closed and won too"}</button>
        </div>
      </Panel>

      <Panel title="Venue holds">
        {d.holds.length === 0 ? <p className="text-sm m-0" style={muted}>No venues held.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 520 }}>
              <thead><tr className="nl-caps text-left">{["Venue", "For", "Hold ends", ""].map((h, i) => <th key={i} className="py-1 pr-3 font-normal">{h}</th>)}</tr></thead>
              <tbody>{d.holds.map(h => (
                <tr key={h.id} style={line}>
                  <td className="py-2 pr-3 font-semibold">{h.venueName}</td>
                  <td className="py-2 pr-3">{h.forWhat}</td>
                  <td className="py-2 pr-3"><Chip tone={tone(h.ends.tone)}>{h.ends.label}</Chip></td>
                  <td className="py-2 text-right">{d.canEdit && <Button kind="outline" onClick={() => setHold(h)}>Edit</Button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="text-xs m-0 mt-3" style={muted}>Reminders before a hold expires.</p>
      </Panel>

      {open && <EnquiryModal e={d.enquiries.find(x => x.id === open.id) ?? open} canEdit={d.canEdit} onClose={() => setOpen(null)} onAction={async action => { await send(`/api/event-records/enquiries/${open.id}`, "PUT", { action }); }} onHold={() => { setHold("new"); }} />}
      {adding && <NewEnquiryModal onClose={() => setAdding(false)} onSave={async b => { if (await send("/api/event-records/enquiries", "POST", b)) setAdding(false); }} />}
      {hold && <HoldModal hold={hold === "new" ? null : hold} forWhat={hold === "new" && open ? `${open.organisation ?? open.name} · ${open.line}` : ""} enquiryId={hold === "new" ? open?.id ?? null : null} onClose={() => setHold(null)}
        onSave={async b => { if (await send(hold === "new" ? "/api/event-records/holds" : `/api/event-records/holds/${hold.id}`, hold === "new" ? "POST" : "PUT", b)) setHold(null); }}
        onDelete={hold === "new" ? undefined : async () => { if (await send(`/api/event-records/holds/${hold.id}`, "DELETE")) setHold(null); }} />}
    </div>
  );
}

function EnquiryModal({ e, canEdit, onClose, onAction, onHold }: { e: Enquiry; canEdit: boolean; onClose: () => void; onAction: (a: "close" | "reopen") => Promise<void>; onHold: () => void }) {
  const router = useRouter();
  const row = (k: string, v: React.ReactNode) => (v ? <div className="flex gap-3 py-2 text-sm" style={line}><span className="nl-caps shrink-0" style={{ width: 90 }}>{k}</span><span className="flex-1" style={{ whiteSpace: "pre-wrap" }}>{v}</span></div> : null);
  return (
    <Modal title={e.organisation ?? e.name} onClose={onClose}>
      <div className="nl-scope flex flex-col gap-1">
        <div className="mb-2"><Chip tone={tone(e.status.tone)}>{e.status.label}</Chip></div>
        {row("From", `${e.name}${e.organisation ? `, ${e.organisation}` : ""}${e.source === "website" ? " (website)" : ""}`)}
        {(e.email || e.phone) && row("Contact", [e.email && <a key="e" href={`mailto:${e.email}`}>{e.email}</a>, e.phone && <a key="p" href={`tel:${e.phone}`} style={{ marginLeft: e.email ? 12 : 0 }}>{e.phone}</a>])}
        {row("Event", e.line)}
        {row("When", e.eventDate ? new Date(`${e.eventDate}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : e.whenText)}
        {row("Message", e.message)}
        {row("Quote", e.quote && `${e.quote.number} · ${e.quote.status === "draft" ? "draft" : e.quote.status}`)}
        <div className="flex flex-wrap gap-2 mt-3">
          {e.quote && <Button href={e.quote.link}>{e.quote.status === "draft" ? "Work on the quote" : "Open the quote"}</Button>}
          {e.eventRecordId && <Button kind="outline" href={`/events/${e.eventRecordId}`}>Open the event</Button>}
          {canEdit && e.open && <Button kind="outline" onClick={() => void fetch("/api/event-records/proposals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enquiryId: e.id }) }).then(r => r.json()).then(j => { if (j.id) router.push(`/events/proposals/${j.id}`); })}>Make a proposal</Button>}
          {canEdit && e.open && <Button kind="outline" onClick={onHold}>Hold a venue</Button>}
          {canEdit && e.open && <Button kind="outline" onClick={() => void onAction("close")}>Close it</Button>}
          {canEdit && e.status.label === "Closed" && <Button kind="outline" onClick={() => void onAction("reopen")}>Reopen</Button>}
        </div>
        {e.quote?.status === "accepted" && !e.eventRecordId && <p className="text-xs m-0 mt-2" style={muted}>Won: set up the event with New from a won quote on the Events page.</p>}
      </div>
    </Modal>
  );
}

function NewEnquiryModal({ onClose, onSave }: { onClose: () => void; onSave: (b: Record<string, string>) => void }) {
  const [f, setF] = useState({ name: "", organisation: "", email: "", phone: "", eventType: "", eventDate: "", guests: "", message: "" });
  const set = (k: keyof typeof f) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal title="New enquiry" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={ev => { ev.preventDefault(); onSave(f); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          <label className="flex flex-col text-xs gap-1">Name<input required style={field} value={f.name} onChange={set("name")} /></label>
          <label className="flex flex-col text-xs gap-1">Organisation<input style={field} value={f.organisation} onChange={set("organisation")} /></label>
          <label className="flex flex-col text-xs gap-1">Email<input type="email" style={field} value={f.email} onChange={set("email")} /></label>
          <label className="flex flex-col text-xs gap-1">Phone<input style={field} value={f.phone} onChange={set("phone")} /></label>
          <label className="flex flex-col text-xs gap-1">Type of event<select style={field} value={f.eventType} onChange={set("eventType")}><option value="">Not sure yet</option>{EVENT_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
          <label className="flex flex-col text-xs gap-1">Date (or the month)<input style={field} placeholder="2027-08-14 or 2027-08" value={f.eventDate} onChange={set("eventDate")} /></label>
          <label className="flex flex-col text-xs gap-1">Guests<input type="number" min={1} style={field} value={f.guests} onChange={set("guests")} /></label>
        </div>
        <label className="flex flex-col text-xs gap-1">What they&apos;re after<textarea rows={4} style={field} value={f.message} onChange={set("message")} /></label>
        <p className="text-xs m-0" style={muted}>It&apos;s added with a draft quote in Quotes, ready to price.</p>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Add the enquiry</Button></div>
      </form>
    </Modal>
  );
}

function HoldModal({ hold, forWhat, enquiryId, onClose, onSave, onDelete }: { hold: Hold | null; forWhat: string; enquiryId: number | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ venueName: hold?.venueName ?? "", forWhat: hold?.forWhat ?? forWhat, heldDate: hold?.heldDate ?? "", expiresAt: hold?.expiresAt ?? "", status: hold?.status ?? "held", notes: hold?.notes ?? "" });
  const set = (k: keyof typeof f) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal title={hold ? `Hold at ${hold.venueName}` : "Hold a venue"} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={ev => { ev.preventDefault(); onSave({ ...f, ...(hold ? {} : { enquiryId }) }); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          <label className="flex flex-col text-xs gap-1">Venue<input required style={field} value={f.venueName} onChange={set("venueName")} /></label>
          <label className="flex flex-col text-xs gap-1">For<input required style={field} placeholder="[Charity] gala · 5 Nov" value={f.forWhat} onChange={set("forWhat")} /></label>
          <label className="flex flex-col text-xs gap-1">Date held<input type="date" style={field} value={f.heldDate} onChange={set("heldDate")} /></label>
          <label className="flex flex-col text-xs gap-1">Hold ends<input type="date" style={field} value={f.expiresAt} onChange={set("expiresAt")} /></label>
          <label className="flex flex-col text-xs gap-1">Status<select style={field} value={f.status} onChange={set("status")}>{Object.entries(HOLD_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        <label className="flex flex-col text-xs gap-1">Notes<textarea rows={2} style={field} value={f.notes} onChange={set("notes")} /></label>
        <p className="text-xs m-0" style={muted}>You and the events lead get a reminder 3 days before the hold ends.</p>
        <div className="flex gap-2 justify-end">{onDelete && <Button kind="outline" onClick={onDelete}>Remove</Button>}<span className="flex-1" /><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}
