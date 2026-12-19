// Events (stage 1.1, 19 Dec 2026): All events — the list by type and status, the year's figures and Coming up.
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import EventsView, { type ListData } from "./EventsView";

export const metadata = { title: "Events · PSG Hub" };

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const session = await auth();
  const u = session?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Events isn&apos;t switched on for you. Ask an admin to turn it on in Admin › Users.</p>;
  const { year } = await searchParams;
  const y = Number(year) || new Date().getUTCFullYear();
  const data = await serverApi<ListData>(`/api/event-records?year=${y}`);
  if (!data) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Events couldn&apos;t load. Refresh to try again.</p>;
  return <div className="nl-scope"><EventsView initial={data} canCreate={r !== "crew" && r !== "finance"} canDashboard={r !== "crew"} /></div>;
}
