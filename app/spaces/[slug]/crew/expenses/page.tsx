// Crew expenses inside the Rentals & Crew space (same page as Finance › Crew expenses).
import CrewExpensesView from "@/app/crew-expenses/CrewExpensesView";
import SpaceCrewFrame, { crewSpaceBase } from "../SpaceCrewFrame";

export const metadata = { title: "Crew expenses · PSG Hub" };

export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ add?: string }> }) {
  const base = await crewSpaceBase((await params).slug);
  const { add } = await searchParams;
  return <SpaceCrewFrame base={base}><CrewExpensesView addCrewId={add && /^\d+$/.test(add) ? Number(add) : null} /></SpaceCrewFrame>;
}
