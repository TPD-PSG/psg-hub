// A meeting poll's voting link (Dec 2026): no login, no Hub menus, only this poll. The browser
// loads the poll itself, so it can send the voter's own key and show their earlier answers.
import VotePage from "./VotePage";
import { CODE_RE } from "@/lib/meetingPollsCore";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "Meeting poll · PSG", robots: { index: false, follow: false } };

export default async function PollLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // PSG brand fonts (served by the Hub itself, no outside font links)
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><VotePage code={CODE_RE.test(code) ? code : null} /></div>;
}
