// Events › Enquiries (stage 2.6, 19 Dec 2026, mock-up "Enquiries and venue holds"): new events work from the PSG
// website and the team, each with its draft quote; venues held, with reminders before a hold ends.
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import EnquiriesView, { type Enquiries } from "./EnquiriesView";

export const metadata = { title: "Events enquiries · PSG Hub" };

export default async function EventsEnquiriesPage() {
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r || r === "crew") return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Enquiries are for the events team.</p>;
  const data = await serverApi<Enquiries>("/api/event-records/enquiries");
  if (!data) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Enquiries couldn&apos;t load. Refresh to try again.</p>;
  return <div className="nl-scope"><EnquiriesView initial={data} /></div>;
}
