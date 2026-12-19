// Events (stage 1.1, 19 Dec 2026): an event's page — the Productions header and left panel, its sections. The
// shared sections are Productions' own tabs on the event's production row.
import { notFound } from "next/navigation";
import { requireEvent, eventJson } from "@/lib/events";
import { loadProductionForViewer } from "@/lib/productionData";
import { visibleGroups } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import type { Production } from "@/app/productions/[id]/shared";
import EventView, { type EventData } from "./EventView";

export const metadata = { title: "Event · PSG Hub" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) {
    if (got.error.status === 404 || got.error.status === 400) notFound();
    const msg = (await got.error.json().catch(() => ({}))).error ?? "You don't have access to this event.";
    return <p className="py-20 text-center text-sm" style={{ color: "var(--psg-muted)" }}>{msg}</p>;
  }
  const prod = await loadProductionForViewer(String(got.event.productionId));
  if (prod.status !== 200) return <p className="py-20 text-center text-sm" style={{ color: "var(--psg-muted)" }}>You don&apos;t have access to this event.</p>;
  const event = JSON.parse(JSON.stringify(await eventJson(got.event))) as EventData;
  const r = got.v.eventsRole;
  return (
    <div className="nl-scope">
      <EventView key={id} initial={event} initialProd={JSON.parse(JSON.stringify(prod.data)) as Production}
        groups={visibleGroups(r, event.eventType, event.sections, await eventsRules())} canEdit={r !== "crew" && r !== "finance"} canSwitchPm={r === "lead" || r === "director"} canManageTeam={got.v.role === "admin" || got.v.role === "member"} canAsk={!!r && r !== "crew"} />
    </div>
  );
}
