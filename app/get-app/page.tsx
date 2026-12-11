// "Get the app" (phone apps stage 10, 11 Dec 2026): the App Store and Google Play buttons for PSG Hub and
// TWS Hub, readable without a login. The "Get the app" email and WhatsApp link here (?app=psg or tws
// for just one), and the web crew app shows the same buttons when it's switched off.
import Image from "next/image";
import { storeLinks } from "@/lib/appSwitchover";
import AppButtons from "@/components/AppButtons";
import type { AppName } from "@/lib/appSwitchoverCore";

export const metadata = { title: "Get the app · PSG Hub and TWS Hub" };
export const dynamic = "force-dynamic";

export default async function GetAppPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const q = (await searchParams).app;
  const apps: AppName[] = q === "psg" || q === "tws" ? [q] : ["psg", "tws"];
  const links = await storeLinks();
  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-10" style={{ backgroundColor: "#0a193d", color: "#fff" }}>
      <div className="w-full max-w-md flex flex-col gap-5">
        <div className="flex justify-center"><div className="bg-white rounded px-3 py-2"><Image src="/psg-logo.png" alt="Production Solutions Group" width={80} height={52} className="object-contain" /></div></div>
        <h1 className="text-2xl font-bold m-0 text-center">Get the app</h1>
        <p className="text-sm m-0 text-center" style={{ color: "rgba(255,255,255,0.75)" }}>Your work, shifts, documents to sign and messages on your phone. Sign in with your Hub email; we email you a code.</p>
        <AppButtons apps={apps} links={links} />
        <p className="text-xs m-0 text-center" style={{ color: "rgba(255,255,255,0.6)" }}><a href="/privacy" className="underline">Privacy</a></p>
      </div>
    </div>
  );
}
