// Crew bookings inside the Rentals & Crew space (same page as Crew › Bookings).
import { serverApi } from "@/lib/serverApi";
import BookingsView, { type BookingsData } from "@/app/crew/bookings/BookingsView";
import SpaceCrewFrame, { crewSpaceBase } from "../SpaceCrewFrame";

export const metadata = { title: "Crew bookings · PSG Hub" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const base = await crewSpaceBase((await params).slug);
  return <SpaceCrewFrame base={base}><BookingsView initial={await serverApi<BookingsData>("/api/crew/plans")} /></SpaceCrewFrame>;
}
