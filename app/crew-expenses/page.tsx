// Crew expenses (stage 2, 6 Dec 2026): Crewing and Finance check what crew send from their booking links.
// ?add=<crewId> opens "Add an expense" for that person (from an emailed invoice).
import CrewExpensesView from "./CrewExpensesView";

export const metadata = { title: "Crew expenses · PSG Hub" };

export default async function CrewExpensesPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const { add } = await searchParams;
  const addCrewId = add && /^\d+$/.test(add) ? Number(add) : null;
  return <CrewExpensesView addCrewId={addCrewId} />;
}
