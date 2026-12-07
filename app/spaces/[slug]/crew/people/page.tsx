// The crew directory (and sign-ups, ?signups=1) inside the Rentals & Crew space (same as Crew › Crew directory).
import { serverApi } from "@/lib/serverApi";
import CrewView, { type CrewMember } from "@/app/crew/CrewView";
import SpaceCrewFrame, { crewSpaceBase } from "../SpaceCrewFrame";

export const metadata = { title: "Crew directory · PSG Hub" };

export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; signups?: string }> }) {
  const base = await crewSpaceBase((await params).slug);
  const sp = await searchParams;
  const data = await serverApi<CrewMember[]>("/api/crew");
  return <SpaceCrewFrame base={base}><CrewView initial={Array.isArray(data) ? data : null} initialSearch={(sp.q ?? "").slice(0, 80)} openSignups={sp.signups === "1"} /></SpaceCrewFrame>;
}
