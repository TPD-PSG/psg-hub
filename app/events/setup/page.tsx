// Events › Set up (stage 1.5, 19 Dec 2026, mock-up "Types, access and alerts"): set up once; every event follows it.
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import SetupView, { type Settings, type Templates } from "./SetupView";

export const metadata = { title: "Events set up · PSG Hub" };

export default async function EventsSetupPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await auth();
  const u = session?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r || r === "crew") return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Events set up is for the events team.</p>;
  const [templates, settings] = await Promise.all([serverApi<Templates>("/api/event-records/templates"), serverApi<Settings>("/api/event-records/settings")]);
  if (!templates || !settings) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Set up couldn&apos;t load. Refresh to try again.</p>;
  return <div className="nl-scope"><SetupView templates={templates} settings={settings} tab={(await searchParams).tab} /></div>;
}
