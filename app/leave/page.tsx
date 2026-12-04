// Holidays and leave (resource planning, Dec 2026): the same API and checks as the browser.
import { Suspense } from "react";
import { serverApi } from "@/lib/serverApi";
import LeaveView, { type Mine } from "./LeaveView";

export const metadata = { title: "Holidays and leave · PSG Hub" };

export default async function LeavePage() {
  const mine = await serverApi<Mine>("/api/leave?tab=mine");
  if (!mine || !("requests" in mine)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Holidays and leave are for PSG staff.</p>;
  return <Suspense><LeaveView initial={mine} /></Suspense>;
}
