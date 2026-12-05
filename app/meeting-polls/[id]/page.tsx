// One meeting poll (Dec 2026): the results grid, the voting link, and voting in the Hub.
import { Suspense } from "react";
import { serverApi } from "@/lib/serverApi";
import PollResults, { type Results } from "./PollResults";

export const metadata = { title: "Meeting poll · PSG Hub" };

export default async function MeetingPollPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = /^\d+$/.test(id) ? await serverApi<Results>(`/api/meeting-polls/${id}`) : null;
  if (!data || !("poll" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>This poll isn&apos;t there, or you&apos;re not on it.</p>;
  return <Suspense><PollResults initial={data} /></Suspense>;
}
