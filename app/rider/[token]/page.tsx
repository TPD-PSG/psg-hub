// Production riders stage 4 (14 Dec 2026): a venue's rider on its no-login link. No Hub menus; the token is the key.
import RiderPublicPage from "./RiderPublicPage";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "Technical rider", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><RiderPublicPage token={/^[A-Za-z0-9_-]{20,80}$/.test(token) ? token : null} /></div>;
}
