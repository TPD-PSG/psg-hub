// Replacing TeamTrack, stage 2b: someone's private link to their place on a crew booking (no login).
import { serverApi } from "@/lib/serverApi";
import CrewBookingView, { type BookingView } from "./CrewBookingView";

export const metadata = { title: "Crew booking · PSG" };

export default async function CrewBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await serverApi<BookingView & { error?: string }>(`/api/crew-booking/${token}`) : null;
  return <CrewBookingView token={token} initial={view && "job" in view ? view : null} />;
}
