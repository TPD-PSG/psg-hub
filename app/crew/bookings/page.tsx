// Replacing TeamTrack, stage 2a (7 Dec 2026): crew bookings, under Crew.
import { serverApi } from "@/lib/serverApi";
import BookingsView, { type BookingsData } from "./BookingsView";

export const metadata = { title: "Crew bookings · PSG Hub" };

export default async function CrewBookingsPage() {
  return <BookingsView initial={await serverApi<BookingsData>("/api/crew/plans")} />;
}
