"use client";

// Events (stage 1.1, 19 Dec 2026): an event's page — the header from the mock-ups (image, name, type, status,
// place and dates, client, team, Edit) and the open section. Shared sections are Productions' own tabs on the
// event's production row, so they behave exactly as they do for a show.
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import Image from "next/image";
import { Avatar, Button } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog } from "@/components/Dialogs";
import { typeLabel, datesLine } from "@/lib/eventsCore";
import type { Production, TabProps } from "@/app/productions/[id]/shared";
import ScheduleTab from "@/app/productions/[id]/tabs/Schedule";
import AdvancingTab from "@/app/productions/[id]/tabs/Advancing";
import RiderTab from "@/app/productions/[id]/tabs/Rider";
import CrewTab from "@/app/productions/[id]/tabs/Crew";
import ContactsTab from "@/app/productions/[id]/tabs/Contacts";
import AccommodationTab from "@/app/productions/[id]/tabs/Accommodation";
import BudgetTab from "@/app/productions/[id]/tabs/Budget";
import HaulageTab from "@/app/productions/[id]/tabs/Haulage";
import DocumentsTab from "@/app/productions/[id]/tabs/Documents";
import LinksTab from "@/app/productions/[id]/tabs/Links";
import { EventFields, StatusChip, eventBody, useEventLists, type EventForm } from "../eventUi";
import OverviewPanel from "./Overview";
import ChecklistPanel from "./Checklist";
import WeatherPanel from "./Weather";
import SitesPanel from "./Sites";
import FundsPanel from "./Funds";
import ClientViewPanel from "./ClientView";
import IncomePanel from "./Income";
import WrapPanel from "./Wrap";
import AskClaude from "./AskClaude";
import SuppliersPanel from "./Suppliers";
import SafetyPanel from "./Safety";
import ContractPanel from "./Contract";
import OnDayPanel from "./OnDay";
import type { TeamRole } from "@/lib/eventsCore";

export type EventData = {
  id: number; number: string | null; productionId: number; eventType: string; status: string; clientType: string | null; bookedVia: string | null;
  contactName: string | null; liveStart: string | null; liveEnd: string | null; capacity: number | null; value: number | null; marginTarget: number | null;
  template: string | null; pmManaged: boolean; pmOnAt: string | null; sections: Record<string, boolean>; teamRoles: TeamRole[]; cameFrom: { label: string; href: string } | null; eventsLeadId: number | null; eventsLead: { id: number; name: string } | null;
  production: {
    id: number; name: string; logoUrl: string | null; color: string | null; venue: string | null; startDate: string | null; endDate: string | null; productionManager: string | null; pmFee: number | null;
    venueRef: { id: number; name: string; city: string | null } | null; bdClient: { id: number; name: string } | null; team: { user: { id: number; name: string } }[];
  };
};
type Groups = { label: string; sections: { key: string; label: string }[] }[];

const toForm = (e: EventData): EventForm => ({
  name: e.production.name, eventType: e.eventType, status: e.status, clientId: e.production.bdClient ? String(e.production.bdClient.id) : "",
  clientType: e.clientType ?? "", contactName: e.contactName ?? "", bookedVia: e.bookedVia ?? "", venueId: e.production.venueRef ? String(e.production.venueRef.id) : "",
  site: e.production.venue ?? "", buildStart: e.production.startDate?.slice(0, 10) ?? "", liveStart: e.liveStart?.slice(0, 10) ?? "", liveEnd: e.liveEnd?.slice(0, 10) ?? "",
  derigEnd: e.production.endDate?.slice(0, 10) ?? "", capacity: e.capacity != null ? String(e.capacity) : "", value: e.value != null ? String(e.value) : "",
  marginTarget: e.marginTarget != null ? String(e.marginTarget) : "", eventsLeadId: e.eventsLeadId ? String(e.eventsLeadId) : "",
});

/** "[Park], [Town]" */
export const placeOf = (e: EventData) => (e.production.venueRef ? [e.production.venueRef.name, e.production.venueRef.city].filter(Boolean).join(", ") : e.production.venue);

function Inner({ initial, initialProd, groups, canEdit, canSwitchPm, canManageTeam, canAsk = false }: { initial: EventData; initialProd: Production; groups: Groups; canEdit: boolean; canSwitchPm: boolean; canManageTeam: boolean; canAsk?: boolean }) {
  const [asking, setAsking] = useState(false);
  const params = useSearchParams();
  const { data: session } = useSession();
  const userRole = (session?.user as { role?: string } | undefined)?.role ?? "member";
  const [event, setEvent] = useState(initial);
  const [prod, setProd] = useState<Production | null>(initialProd);
  const [editing, setEditing] = useState(false);
  const allowed = new Set(groups.flatMap(g => g.sections.map(s => s.key)));
  const asked = params.get("section") ?? "overview";
  const section = allowed.has(asked) ? asked : allowed.has("overview") ? "overview" : (groups[0]?.sections[0]?.key ?? "");

  async function reload() {
    const [er, pr] = await Promise.all([fetch(`/api/event-records/${event.id}`), fetch(`/api/productions/${event.productionId}`)]);
    if (er.ok) setEvent(await er.json());
    if (pr.ok) setProd(await pr.json());
  }
  if (!prod) return null;
  const tabProps: TabProps = { prod, setProd, reload };
  const place = placeOf(event);
  const dates = datesLine(event.production.startDate, event.liveStart, event.liveEnd, event.production.endDate);

  return (
    <div className="flex flex-col gap-5">
      {/* Header (mock-ups): image, name, type, status; place and dates; client and contact; the team; Edit */}
      <header className="flex flex-wrap items-start gap-4">
        <div className="relative shrink-0 flex items-center justify-center overflow-hidden" style={{ width: 88, height: 88, background: "var(--nl-panel)", border: "1px solid var(--nl-border)" }}>
          {event.production.logoUrl ? <Image src={event.production.logoUrl} alt="" fill className="object-contain p-1" /> : <span className="font-bold" style={{ color: "var(--nl-text-muted)" }}>{event.production.name.slice(0, 2).toUpperCase()}</span>}
        </div>
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {event.production.color && <span className="nl-dot" style={{ background: event.production.color }} aria-hidden="true" />}
            <h1 className="m-0" style={{ fontSize: 26, lineHeight: "32px", fontWeight: 800 }}>{event.production.name}</h1>
            <span className="text-sm" style={{ color: "var(--nl-text-muted)" }}>{typeLabel(event.eventType)}</span>
            <StatusChip status={event.status} />
            {event.number && <span className="nl-caps">{event.number}</span>}
          </div>
          {(place || dates) && <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>{[place, dates].filter(Boolean).join(" · ")}{event.bookedVia ? ` · booked via ${event.bookedVia}` : ""}</p>}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {(event.production.bdClient || event.contactName) && <span>{[event.production.bdClient?.name, event.contactName].filter(Boolean).join(" · ")}</span>}
            <Team event={event} canManage={canManageTeam} onChange={reload} />
          </div>
        </div>
        {(canEdit || canAsk) && <div className="ml-auto flex gap-2">{canAsk && <Button kind="outline" onClick={() => setAsking(true)}>✦ Ask Claude</Button>}{canEdit && <Button kind="outline" onClick={() => setEditing(true)}>Edit</Button>}</div>}
      </header>

      {section === "overview" && <OverviewPanel event={event} canEdit={canEdit} canSwitchPm={canSwitchPm} onChange={e => { setEvent(e); void reload(); }} />}
      {section === "checklist" && <ChecklistPanel eventId={event.id} canEdit={canEdit} teamRoles={event.teamRoles.map(t => t.role)} />}
      {section === "checklist" && <WeatherPanel eventId={event.id} canEdit={canEdit} />}
      {section === "dates" && <SitesPanel eventId={event.id} />}
      {section === "funds" && <FundsPanel eventId={event.id} />}
      {section === "clientview" && <ClientViewPanel eventId={event.id} />}
      {section === "income" && <IncomePanel eventId={event.id} />}
      {section === "wrap" && <WrapPanel eventId={event.id} onStatus={() => void reload()} />}
      {section === "suppliers" && <SuppliersPanel eventId={event.id} />}
      {section === "safety" && <SafetyPanel eventId={event.id} tabProps={tabProps} canEditHs={canEdit && (userRole === "admin" || userRole === "member")} />}
      {section === "contract" && <ContractPanel eventId={event.id} />}
      {section === "onday" && <OnDayPanel eventId={event.id} />}
      {section === "schedule" && <ScheduleTab {...tabProps} />}
      {section === "advancing" && <AdvancingTab {...tabProps} />}
      {section === "rider" && <RiderTab {...tabProps} />}
      {section === "crew" && <CrewTab {...tabProps} />}
      {section === "contacts" && <ContactsTab {...tabProps} />}
      {section === "accommodation" && <AccommodationTab {...tabProps} />}
      {section === "budget" && <BudgetTab {...tabProps} isAdmin={userRole === "admin"} userRole={userRole} />}
      {section === "haulage" && <HaulageTab {...tabProps} />}
      {section === "documents" && <DocumentsTab {...tabProps} />}
      {section === "links" && <LinksTab {...tabProps} />}
      {!section && <p className="text-sm" style={{ color: "var(--nl-text-muted)" }}>Nothing on this event is open to you yet. Run sheets for crew arrive with the On the day stage.</p>}

      {asking && <AskClaude eventId={event.id} onClose={() => setAsking(false)} />}
      {editing && <EditEvent event={event} onClose={() => setEditing(false)} onSaved={e => { setEvent(e); setEditing(false); void reload(); }} />}
    </div>
  );
}

/** The team on the header: initials, add and remove (the production's team, which is also the event's). */
function Team({ event, canManage, onChange }: { event: EventData; canManage: boolean; onChange: () => void }) {
  const [people, setPeople] = useState<{ id: number; name: string }[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open && !people) fetch("/api/users").then(r => (r.ok ? r.json() : [])).then(d => setPeople(Array.isArray(d) ? d : [])).catch(() => setPeople([])); }, [open, people]);
  const team = event.production.team.map(t => t.user);
  async function add(userId: number) {
    setOpen(false);
    const r = await fetch(`/api/productions/${event.productionId}/team`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }) });
    if (!r.ok) await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't add them");
    onChange();
  }
  async function remove(userId: number, name: string) {
    if (!canManage) return;
    const r = await fetch(`/api/productions/${event.productionId}/team/${userId}`, { method: "DELETE" });
    if (!r.ok) await alertDialog((await r.json().catch(() => ({}))).error ?? `Couldn't take ${name} off`);
    onChange();
  }
  return (
    <span className="relative flex items-center gap-1" aria-label={`Team: ${team.map(t => t.name).join(", ") || "nobody yet"}`}>
      {team.map(t => (
        <button key={t.id} type="button" onClick={() => void remove(t.id, t.name)} disabled={!canManage} title={canManage ? `Take ${t.name} off the team` : t.name} className="nl-focus" style={{ background: "none", border: 0, padding: 0, cursor: canManage ? "pointer" : "default" }}>
          <Avatar name={t.name} size={26} color={event.eventsLeadId === t.id ? "var(--nl-accent)" : undefined} />
        </button>
      ))}
      {canManage && (
        <button type="button" onClick={() => setOpen(o => !o)} aria-label="Add to the team" className="nl-focus" style={{ width: 26, height: 26, borderRadius: "50%", border: "2px dashed var(--nl-border)", background: "none", color: "var(--nl-text-muted)", cursor: "pointer" }}>+</button>
      )}
      {team.length > 0 && <span className="text-xs ml-1" style={{ color: "var(--nl-text-muted)" }}>{team.map(t => (event.eventsLeadId === t.id ? `${t.name.split(" ")[0]} (events lead)` : t.name.split(" ")[0])).join(", ")}</span>}
      {open && (
        <div className="absolute left-0 top-8 z-20 nl-panel overflow-auto" style={{ width: 220, maxHeight: 280 }}>
          {people === null ? <p className="text-sm px-3 py-2 m-0">Loading…</p> : people.filter(p => !team.some(t => t.id === p.id)).map(p => (
            <button key={p.id} type="button" onClick={() => void add(p.id)} className="w-full text-left px-3 py-2 text-sm nl-focus" style={{ background: "none", border: 0, color: "var(--nl-text)", cursor: "pointer" }}>{p.name}</button>
          ))}
        </div>
      )}
    </span>
  );
}

function EditEvent({ event, onClose, onSaved }: { event: EventData; onClose: () => void; onSaved: (e: EventData) => void }) {
  const lists = useEventLists();
  const [form, setForm] = useState<EventForm>(() => toForm(event));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await fetch(`/api/event-records/${event.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(eventBody(form)) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "Couldn't save");
    onSaved(d);
  }
  return (
    <Modal title="Edit event" onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-4">
        <EventFields form={form} set={p => setForm(f => ({ ...f, ...p }))} lists={lists} showStatus />
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end">
          <Button kind="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function EventView(props: { initial: EventData; initialProd: Production; groups: Groups; canEdit: boolean; canSwitchPm: boolean; canManageTeam: boolean; canAsk?: boolean }) {
  return <Suspense><Inner {...props} /></Suspense>;
}
