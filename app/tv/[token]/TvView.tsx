"use client";

// A TV screen (14 Dec 2026): big text on a dark background in the company's colours, a clock in the corner,
// the screen's pages one after another, fresh data every five minutes and a full reload each night.
// Out of hours it dims to the clock and logo.
import { useEffect, useMemo, useState } from "react";
import { isNight, TV_PAGES } from "@/lib/tvScreenCore";
import type { ScreenFeed } from "@/lib/tvScreen";

const REFRESH_MS = 5 * 60e3;
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif";
const londonDay = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
const time = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
const longDate = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** The company colour, darkened for the background. */
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v * f).toString(16).padStart(2, "0");
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

export default function TvView({ token, initial }: { token: string; initial: ScreenFeed }) {
  const [feed, setFeed] = useState(initial);
  const [now, setNow] = useState(() => new Date());
  const [index, setIndex] = useState(0);
  const [lost, setLost] = useState(false);
  const [gone, setGone] = useState(false);

  // The clock
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);

  // Fresh data every five minutes; if the Hub can't be reached, keep showing what we had and say so
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch(`/api/tv/${token}`, { cache: "no-store" }).catch(() => null);
      if (r?.status === 404) { setGone(true); return; }
      const j = r?.ok ? await r.json().catch(() => null) : null;
      if (!j) { setLost(true); return; }
      setLost(false); setGone(false); setFeed(j);
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [token]);

  // A full reload once a night (after 3am, London), so a new Hub version reaches the screen
  useEffect(() => {
    const loaded = londonDay(new Date());
    const t = setInterval(() => {
      const d = new Date();
      if (londonDay(d) !== loaded && Number(d.toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" })) >= 3) location.reload();
    }, 60e3);
    return () => clearInterval(t);
  }, []);

  // Keep the TV's browser from going to sleep, where it allows it
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const ask = async () => { try { lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<typeof lock> } }).wakeLock?.request("screen") ?? null; } catch { /* not allowed: fine */ } };
    ask();
    const again = () => { if (document.visibilityState === "visible") ask(); };
    document.addEventListener("visibilitychange", again);
    return () => { document.removeEventListener("visibilitychange", again); lock?.release().catch(() => null); };
  }, []);

  // Next page every so many seconds
  const pages = feed.pages;
  useEffect(() => {
    if (pages.length < 2) return;
    const t = setInterval(() => setIndex(i => (i + 1) % pages.length), Math.max(5, feed.secondsPerPage) * 1000);
    return () => clearInterval(t);
  }, [pages.length, feed.secondsPerPage]);

  const night = isNight(feed.dayStart, feed.dayEnd, now);
  const page = pages[index % pages.length] ?? "welcome";
  const bg = useMemo(() => shade(feed.look.color, 0.35), [feed.look.color]);
  const updated = new Date(feed.at);

  if (night) {
    return (
      <div style={{ position: "fixed", inset: 0, background: "#000", color: "#6b7280", fontFamily: FONT, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "3vh", cursor: "none" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the screen's own logo route */}
        <img src={feed.look.logoUrl} alt={feed.look.company} style={{ height: "10vh", width: "auto", opacity: 0.35, background: "#fff", padding: "1vh 1.5vh", borderRadius: 8 }} />
        <div style={{ fontSize: "16vh", fontWeight: 200, fontVariantNumeric: "tabular-nums", color: "#8b93a3" }}>{time(now)}</div>
        <div style={{ fontSize: "3vh" }}>{longDate(now)}</div>
        {gone && <div style={{ fontSize: "2.2vh", color: "#f28b82" }}>This screen&apos;s link has been switched off</div>}
      </div>
    );
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: `radial-gradient(ellipse at top left, ${shade(feed.look.color, 0.6)} 0%, ${bg} 55%, #05070d 100%)`, color: "#fff", fontFamily: FONT, display: "flex", flexDirection: "column", cursor: "none", overflow: "hidden" }}>
      {/* Top strip: logo, screen name, clock */}
      <header style={{ display: "flex", alignItems: "center", gap: "2vw", padding: "2.5vh 3vw", borderBottom: "1px solid rgba(255,255,255,0.12)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the screen's own logo route */}
        <img src={feed.look.logoUrl} alt={feed.look.company} style={{ height: "6vh", width: "auto", background: "#fff", padding: "0.6vh 1vh", borderRadius: 6 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: "3.4vh", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{TV_PAGES.find(p => p.key === page)?.label ?? ""}</div>
          <div style={{ fontSize: "2vh", color: "rgba(255,255,255,0.65)" }}>{feed.name} · {feed.place}</div>
        </div>
        {/* The Welcome page has its own big clock, so the corner one steps aside there */}
        {page !== "welcome" && <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "6vh", fontWeight: 300, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{time(now)}</div>
          <div style={{ fontSize: "2vh", color: "rgba(255,255,255,0.65)", marginTop: "0.6vh" }}>{longDate(now)}</div>
        </div>}
      </header>

      <main style={{ flex: 1, minHeight: 0, padding: "4vh 3vw" }}>
        {page === "welcome" && <Welcome feed={feed} now={now} />}
      </main>

      {/* Bottom strip: which page of how many, when it last updated, any lost connection */}
      <footer style={{ display: "flex", alignItems: "center", gap: "2vw", padding: "1.6vh 3vw", fontSize: "1.8vh", color: "rgba(255,255,255,0.55)", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
        {pages.length > 1 && (
          <div style={{ display: "flex", gap: "0.8vh" }}>
            {pages.map((p, i) => <span key={p} style={{ width: "1.2vh", height: "1.2vh", borderRadius: 999, background: i === index % pages.length ? "#fff" : "rgba(255,255,255,0.25)" }} />)}
          </div>
        )}
        <div style={{ flex: 1 }} />
        {gone ? <span style={{ color: "#f28b82", fontWeight: 600 }}>This screen&apos;s link has been switched off</span>
          : lost ? <span style={{ color: "#f2c46b", fontWeight: 600 }}>Can&apos;t reach the Hub: showing what it had at {time(updated)}</span>
          : <span>Updated {time(updated)}</span>}
      </footer>
    </div>
  );
}

function Welcome({ feed, now }: { feed: ScreenFeed; now: Date }) {
  const h = Number(now.toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }));
  const hello = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: "3vh" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the screen's own logo route */}
      <img src={feed.look.logoUrl} alt={feed.look.company} style={{ height: "18vh", width: "auto", background: "#fff", padding: "2vh 3vh", borderRadius: 14 }} />
      <div style={{ fontSize: "7vh", fontWeight: 700 }}>{hello}</div>
      <div style={{ fontSize: "20vh", fontWeight: 200, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{time(now)}</div>
      <div style={{ fontSize: "4vh", color: "rgba(255,255,255,0.75)" }}>{longDate(now)}</div>
    </div>
  );
}
