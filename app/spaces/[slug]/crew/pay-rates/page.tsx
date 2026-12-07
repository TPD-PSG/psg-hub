// Pay rates and IR35 inside the Rentals & Crew space (same page as Crew › Rates and IR35).
// (The space's own /rates is the rentals rate card.)
import { serverApi } from "@/lib/serverApi";
import RatesView, { type RatesData } from "@/app/crew/rates/RatesView";
import SpaceCrewFrame, { crewSpaceBase } from "../SpaceCrewFrame";

export const metadata = { title: "Rates and IR35 · PSG Hub" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const base = await crewSpaceBase((await params).slug);
  return <SpaceCrewFrame base={base}><RatesView initial={await serverApi<RatesData>("/api/crew-pay-rates?all=1")} /></SpaceCrewFrame>;
}
