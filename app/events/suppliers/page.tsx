// Events › Suppliers (stage 2.1, 19 Dec 2026, mock-up "Supplier directory"): every events supplier, from the
// Hub's one supplier register, with ratings, certificates and past events.
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import DirectoryView, { type Directory } from "./DirectoryView";

export const metadata = { title: "Events suppliers · PSG Hub" };

export default async function EventsSuppliersPage() {
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r || r === "crew") return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>The supplier directory is for the events team.</p>;
  const data = await serverApi<Directory>("/api/event-records/suppliers");
  if (!data) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Suppliers couldn&apos;t load. Refresh to try again.</p>;
  return <div className="nl-scope"><DirectoryView initial={data} /></div>;
}
