// Events stage 2.5: the public signing link for an event contract or variation. No login, no Hub menus; the random
// code is the key.
import ContractSignPage from "./ContractSignPage";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const metadata = { title: "Event contract to sign", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <div className={`${nlBody.variable} ${nlCaps.variable}`}><ContractSignPage code={/^[A-Za-z0-9_-]{20,80}$/.test(code) ? code : null} /></div>;
}
