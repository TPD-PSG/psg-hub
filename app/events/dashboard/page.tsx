// Events stage 5.1 (19 Dec 2026, mock-up "Events dashboard"): revenue, margin, client score and re-bookings by
// event type, client and events lead.
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import Dashboard, { type DashData } from "./Dashboard";

export const metadata = { title: "Events dashboard · PSG Hub" };

export default async function EventsDashboardPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const session = await auth();
  const u = session?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r || r === "crew") return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>The Events dashboard is for the events team, Finance and directors.</p>;
  const { year } = await searchParams;
  const y = Number(year) || new Date().getUTCFullYear();
  const data = await serverApi<DashData>(`/api/event-records/dashboard?year=${y}`);
  if (!data) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>The dashboard couldn&apos;t load. Refresh to try again.</p>;
  return <div className="nl-scope"><Dashboard d={data} /></div>;
}
