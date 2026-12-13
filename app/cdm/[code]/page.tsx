// CDM appointment letters (13 Dec 2026): the public signing link. No login, no Hub menus; the random code is the key.
import CdmSignPage from "./CdmSignPage";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "CDM appointment to sign", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><CdmSignPage code={/^[A-Za-z0-9_-]{20,80}$/.test(code) ? code : null} /></div>;
}
