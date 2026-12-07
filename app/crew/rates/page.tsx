// Replacing TeamTrack, stage 4a (7 Dec 2026): Rates and IR35, under Crew. PSG staff only.
import { serverApi } from "@/lib/serverApi";
import RatesView, { type RatesData } from "./RatesView";

export const metadata = { title: "Rates and IR35 · PSG Hub" };

export default async function CrewRatesPage() {
  return <RatesView initial={await serverApi<RatesData>("/api/crew-pay-rates?all=1")} />;
}
