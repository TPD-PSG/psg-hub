// Availability checks (8 Dec 2026): someone's private link to say which days they're free (no login).
import { serverApi } from "@/lib/serverApi";
import AvailabilityView, { type AvailView } from "./AvailabilityView";

export const metadata = { title: "Are you free? · PSG" };

export default async function CrewAvailabilityPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await serverApi<AvailView & { error?: string }>(`/api/crew-availability/${token}`) : null;
  return <AvailabilityView token={token} initial={view && "job" in view ? view : null} />;
}
