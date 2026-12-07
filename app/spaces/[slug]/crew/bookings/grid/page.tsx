// The crew grid inside the Rentals & Crew space (same page as Crew › Crew grid).
import CrewGridView from "@/app/crew/bookings/grid/CrewGridView";
import SpaceCrewFrame, { crewSpaceBase } from "../../SpaceCrewFrame";

export const metadata = { title: "Crew grid · PSG Hub" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const base = await crewSpaceBase((await params).slug);
  return <SpaceCrewFrame base={base}><CrewGridView /></SpaceCrewFrame>;
}
