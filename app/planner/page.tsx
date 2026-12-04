// The resource planner (resource planning, Dec 2026): the same API and checks as the browser.
import { Suspense } from "react";
import { serverApi } from "@/lib/serverApi";
import PlannerView, { type PlanData } from "./PlannerView";

export const metadata = { title: "Resource planner · PSG Hub" };

export default async function PlannerPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const data = await serverApi<PlanData>(`/api/planner${from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? `?from=${from}` : ""}`);
  if (!data || !("days" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>The resource planner is for PSG staff.</p>;
  return <Suspense><PlannerView initial={data} /></Suspense>;
}
