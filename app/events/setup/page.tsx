// Events › Set up (stage 1.5, 19 Dec 2026, mock-up "Types, access and alerts"): set up once; every event follows it.
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import SetupView, { type Templates } from "./SetupView";

export const metadata = { title: "Events set up · PSG Hub" };

export default async function EventsSetupPage() {
  const session = await auth();
  const u = session?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r || r === "crew") return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Events set up is for the events team.</p>;
  const templates = await serverApi<Templates>("/api/event-records/templates");
  if (!templates) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Set up couldn&apos;t load. Refresh to try again.</p>;
  return <div className="nl-scope"><SetupView templates={templates} /></div>;
}
