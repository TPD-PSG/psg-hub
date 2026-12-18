// A TV screen (14 Dec 2026): no login, no Hub menus. The secret token in the address is the key; an admin
// makes it in Admin › TV screens and can switch it off or swap it at any time.
import { screenFeed } from "@/lib/tvScreen";
import Link from "next/link";
import TvView from "./TvView";
import { liteScript } from "@/lib/tvLite";

export const metadata = { title: "PSG Hub screen", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TvPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const feed = await screenFeed(token);
  if (!feed) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#05070d", color: "#c9cfdc", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif", textAlign: "center", padding: 40 }}>
        <div>
          <div style={{ fontSize: "clamp(28px, 4vw, 64px)", fontWeight: 700, color: "#fff" }}>This screen is switched off</div>
          <p style={{ fontSize: "clamp(16px, 1.8vw, 28px)", marginTop: 16 }}>Its link has been switched off or replaced. An admin can give it a new one in the Hub, under Admin › TV screens.</p>
          <p style={{ fontSize: "clamp(16px, 1.8vw, 28px)", marginTop: 16 }}>To link this TV again, go to <b style={{ color: "#fff" }}><Link href="/tv?new=1" style={{ color: "#fff" }}>hub.production-solutions.group/tv</Link></b>.</p>
        </div>
      </div>
    );
  }
  return (
    <>
      <TvView token={token} initial={feed} />
      {/* Old TV browsers that can't run the screen's app code: a plain script turns the pages instead (lib/tvLite.ts) */}
      <script dangerouslySetInnerHTML={{ __html: liteScript({ secondsPerPage: feed.secondsPerPage, seasonal: feed.seasonal, seasonMode: feed.seasonMode, seasonIntensity: feed.seasonIntensity, today: new Date() }) }} />
    </>
  );
}
