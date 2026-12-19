// Server side of Business Development: deals, clients, entities and the people who can own deals
// arrive with the page.
import { serverApi } from "@/lib/serverApi";
import BDView, { type Opportunity, type Client, type EntityOption, type UserOption } from "./BDView";
import { auth } from "@/auth";
import { canUseEvents } from "@/lib/eventsCore";
import { eventsFocusYear, eventsTeamYear } from "@/lib/eventSettings";

export default async function BDPage() {
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const [opps, clients, entities, users, events] = await Promise.all([
    serverApi<Opportunity[]>("/api/opportunities"),
    serverApi<Client[]>("/api/clients"),
    serverApi<EntityOption[]>("/api/entities"),
    serverApi<UserOption[]>("/api/users"),
    // The events team's row (Events stage 1.5b): its revenue against its own target, for those with Events
    canUseEvents(u?.role, u?.permissions ?? null) ? eventsTeamYear(eventsFocusYear()) : Promise.resolve(null),
  ]);
  const ok = Array.isArray(opps) && Array.isArray(clients);
  return <BDView initial={ok ? { opps, clients, entities: Array.isArray(entities) ? entities : [], users: Array.isArray(users) ? users : [] } : null} events={events} />;
}
