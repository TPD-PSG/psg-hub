// Events stage 2.8: a client's proposal link. No login, no Hub menus; the random code is the key.
import ProposalLinkPage from "./ProposalLinkPage";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "Your event proposal", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><ProposalLinkPage code={/^[A-Za-z0-9_-]{20,80}$/.test(code) ? code : null} /></div>;
}
