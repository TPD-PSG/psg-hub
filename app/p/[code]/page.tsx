// A meeting poll's voting link (Dec 2026): no login, no Hub menus, only this poll. The browser
// loads the poll itself, so it can send the voter's own key and show their earlier answers.
import VotePage from "./VotePage";
import { CODE_RE } from "@/lib/meetingPollsCore";

export const metadata = { title: "Meeting poll · PSG", robots: { index: false, follow: false } };

export default async function PollLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <VotePage code={CODE_RE.test(code) ? code : null} />;
}
