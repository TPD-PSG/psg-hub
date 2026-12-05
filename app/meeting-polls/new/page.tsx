// Meeting polls (Dec 2026): make a poll. PSG staff only (the API says so too).
import { Suspense } from "react";
import { serverApi } from "@/lib/serverApi";
import NewPoll, { type Setup } from "./NewPoll";

export const metadata = { title: "New meeting poll · PSG Hub" };

export default async function NewPollPage() {
  const data = await serverApi<Setup & { canCreate: boolean }>("/api/meeting-polls");
  if (!data || !data.canCreate) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Meeting polls are made by PSG staff.</p>;
  return <Suspense><NewPoll setup={data} /></Suspense>;
}
