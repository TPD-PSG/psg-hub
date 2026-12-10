// An applicant's interview booking link (Recruitment stage 4, Dec 2026): no login, no Hub menus, only
// this interview's times. The browser loads the times itself.
import BookPage from "./BookPage";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "Choose your interview time", robots: { index: false, follow: false } };

export default async function InterviewLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><BookPage code={/^[A-Za-z0-9_-]{10,80}$/.test(code) ? code : null} /></div>;
}
