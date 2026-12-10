// Recruitment stage 6 (10 Dec 2026): "can we keep your details?" for the talent pool. No login, no Hub menus; the random code is the key.
import StayPage from "./StayPage";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "Keeping your details", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><StayPage code={/^[A-Za-z0-9_-]{10,80}$/.test(code) ? code : null} /></div>;
}
