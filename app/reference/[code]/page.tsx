// Recruitment stage 5 (10 Dec 2026): a public reference link. No login, no Hub menus; the random code is the key.
import ReferencePage from "./ReferencePage";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "Reference request", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><ReferencePage code={/^[A-Za-z0-9_-]{10,80}$/.test(code) ? code : null} /></div>;
}
