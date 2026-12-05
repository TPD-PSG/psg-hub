// Meeting polls (Dec 2026): the polls I run or am invited to. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import PollsView, { type PollList } from "./PollsView";

export const metadata = { title: "Meeting polls · PSG Hub" };

export default async function MeetingPollsPage() {
  const data = await serverApi<PollList>("/api/meeting-polls");
  return <PollsView initial={data && "polls" in data ? data : null} />;
}
