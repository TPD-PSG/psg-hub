"use client";

// A TV screen (14 Dec 2026): big text on a dark background in the company's colours, a clock in the corner,
// the screen's pages one after another, fresh data every five minutes and a full reload each night.
// Out of hours it dims to the clock and logo.
import { useEffect, useMemo, useState } from "react";
import { isNight, SEASONAL_EVERY_MS, TV_PAGES, type TvLine, type TvMark } from "@/lib/tvScreenCore";
import SeasonalOverlay from "@/components/SeasonalOverlay";
import type { ScreenFeed } from "@/lib/tvScreen";

const REFRESH_MS = 5 * 60e3;
/** The Hub's seasonal effects (snow) sit on top of every page: logos go above them, so snow falls behind, not through. */
const ABOVE_SNOW: React.CSSProperties = { position: "relative", zIndex: 10000 };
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

// Spacing for browsers without gap in flex rows (see noFlexGap)
const GAP_FALLBACK = ".nfg [data-g=row]>*+*,.nfg[data-g=row]>*+*{margin-left:var(--g)}.nfg [data-g=col]>*+*,.nfg[data-g=col]>*+*{margin-top:var(--g)}";

export default function TvView({ token, initial }: { token: string; initial: ScreenFeed }) {
  const [feed, setFeed] = useState(initial);
  const [now, setNow] = useState(() => new Date());
  const [index, setIndex] = useState(0);
  const [lost, setLost] = useState(false);
  const [gone, setGone] = useState(false);

  // The clock
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  // Older TV browsers (Toby's office Toshiba, 18 Dec 2026) ignore gap in flex rows: spot that and space with margins instead
  const [noFlexGap, setNoFlexGap] = useState(false);
  useEffect(() => {
    const d = document.createElement("div");
    d.style.cssText = "display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden";
    d.appendChild(document.createElement("div")); d.appendChild(document.createElement("div"));
    document.body.appendChild(d);
    const works = d.scrollHeight === 1;
    document.body.removeChild(d);
    if (!works) setNoFlexGap(true); // eslint-disable-line react-hooks/set-state-in-effect -- a one-off browser check
  }, []);
  // The screen's app code is running: the plain backup script (lib/tvLite.ts) for old TV browsers stands down
  useEffect(() => { (window as unknown as { __tvLive?: boolean }).__tvLive = true; }, []);
  // hub…/tv goes straight back to this screen next time (18 Dec 2026)
  useEffect(() => { try { localStorage.setItem("psg-tv-link", token); } catch { /* no storage: link again with a code */ } }, [token]);

  // Fresh data every five minutes; if the Hub can't be reached, keep showing what we had and say so
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch(`/api/tv/${token}`, { cache: "no-store" }).catch(() => null);
      if (r?.status === 404) { setGone(true); return; }
      const j = r?.ok ? await r.json().catch(() => null) : null;
      if (!j) { setLost(true); return; }
      // A new Hub version has gone live: load it now rather than waiting for the nightly reload (18 Dec 2026)
      if (j.version && initial.version && j.version !== initial.version) { location.reload(); return; }
      setLost(false); setGone(false); setFeed(j);
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [token, initial.version]);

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

  // Seasonal effects: "limited" starts a fresh short fall every 15 minutes
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (feed.seasonal !== "limited") return;
    const t = setInterval(() => setBurst(b => b + 1), SEASONAL_EVERY_MS);
    return () => clearInterval(t);
  }, [feed.seasonal]);

  const night = isNight(feed.dayStart, feed.dayEnd, now);
  const page = pages[index % pages.length] ?? "welcome";
  const bg = useMemo(() => shade(feed.look.color, 0.35), [feed.look.color]);
  const updated = new Date(feed.at);

  if (night) {
    return (
      <div className={noFlexGap ? "nfg" : undefined} data-g="col" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, /* not inset: older TV browsers (18 Dec 2026) */ background: "#000", color: "#6b7280", fontFamily: FONT, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "3vh", ["--g" as string]: "3vh", cursor: "none" }}>
        {noFlexGap && <style>{GAP_FALLBACK}</style>}
        {/* eslint-disable-next-line @next/next/no-img-element -- the screen's own logo route */}
        <img src={feed.look.logoUrl} alt={feed.look.company} style={{ ...ABOVE_SNOW, height: "10vh", width: "auto", opacity: 0.35, background: "#fff", padding: "1vh 1.5vh", borderRadius: 8 }} />
        <div data-tvtime="" style={{ fontSize: "16vh", fontWeight: 200, fontVariantNumeric: "tabular-nums", color: "#8b93a3" }}>{time(now)}</div>
        <div data-tvdate="" style={{ fontSize: "3vh" }}>{longDate(now)}</div>
        {gone && <div style={{ fontSize: "2.2vh", color: "#f28b82" }}>This screen&apos;s link has been switched off</div>}
      </div>
    );
  }

  return (
    <div className={noFlexGap ? "nfg" : undefined} style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, /* not inset: older TV browsers (18 Dec 2026) */ background: `radial-gradient(ellipse at top left, ${shade(feed.look.color, 0.6)} 0%, ${bg} 55%, #05070d 100%)`, color: "#fff", fontFamily: FONT, display: "flex", flexDirection: "column", cursor: "none", overflow: "hidden" }}>
      {noFlexGap && <style>{GAP_FALLBACK}</style>}
      {/* Top strip: logo, screen name, clock */}
      <header data-g="row" style={{ display: "flex", alignItems: "center", gap: "2vw", ["--g" as string]: "2vw", padding: "2.5vh 3vw", borderBottom: "1px solid rgba(255,255,255,0.12)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the screen's own logo route */}
        <img src={feed.look.logoUrl} alt={feed.look.company} style={{ ...ABOVE_SNOW, height: "6vh", width: "auto", background: "#fff", padding: "0.6vh 1vh", borderRadius: 6 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div data-tvlabel="" style={{ fontSize: "3.4vh", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{TV_PAGES.find(p => p.key === page)?.label ?? ""}</div>
          <div style={{ fontSize: "2vh", color: "rgba(255,255,255,0.65)" }}>{feed.name} · {feed.place}</div>
        </div>
        {/* The Welcome page has its own big clock, so the corner one steps aside there */}
        <div data-tvcorner="" style={{ textAlign: "right", display: page === "welcome" ? "none" : undefined }}>
          <div data-tvtime="" style={{ fontSize: "6vh", fontWeight: 300, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{time(now)}</div>
          <div data-tvdate="" style={{ fontSize: "2vh", color: "rgba(255,255,255,0.65)", marginTop: "0.6vh" }}>{longDate(now)}</div>
        </div>
      </header>

      <main style={{ flex: 1, minHeight: 0, padding: "4vh 3vw" }}>
        {/* Every page is drawn, only this one shown: an old TV browser's backup script (lib/tvLite.ts) can then turn them over */}
        {pages.map(k => (
          <div key={k} data-tvpage={k} data-tvname={TV_PAGES.find(p => p.key === k)?.label ?? ""} style={{ height: "100%", display: k === page ? undefined : "none" }}>
            {k === "welcome" && <Welcome feed={feed} now={now} />}
            {k === "today" && <Today data={feed.data.today} />}
            {k === "crew" && <Crew data={feed.data.crew} />}
            {k === "builds" && <Builds data={feed.data.builds} />}
            {k === "yard" && <Yard data={feed.data.yard} />}
            {k === "announcements" && <Announcement data={feed.data.announcement} />}
            {k === "hs" && <Hs data={feed.data.hs} />}
            {k === "whatsnew" && <WhatsNew data={feed.data.whatsnew} />}
            {k === "needs" && <Needs data={feed.data.needs} />}
            {k === "money" && <Money data={feed.data.money} />}
            {k === "apps" && <Apps data={feed.data.apps} />}
          </div>
        ))}
      </main>

      {/* Bottom strip: which page of how many, when it last updated, any lost connection */}
      <footer data-g="row" style={{ display: "flex", alignItems: "center", gap: "2vw", ["--g" as string]: "2vw", padding: "1.6vh 3vw", fontSize: "1.8vh", color: "rgba(255,255,255,0.55)", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
        {pages.length > 1 && (
          <div data-g="row" style={{ display: "flex", gap: "0.8vh", ["--g" as string]: "0.8vh" }}>
            {pages.map((p, i) => <span key={p} data-tvdot="" style={{ width: "1.2vh", height: "1.2vh", borderRadius: 999, background: i === index % pages.length ? "#fff" : "rgba(255,255,255,0.25)" }} />)}
          </div>
        )}
        <div style={{ flex: 1 }} />
        {gone ? <span style={{ color: "#f28b82", fontWeight: 600 }}>This screen&apos;s link has been switched off</span>
          : lost ? <span style={{ color: "#f2c46b", fontWeight: 600 }}>Can&apos;t reach the Hub: showing what it had at {time(updated)}</span>
          : <span>Updated {time(updated)}</span>}
      </footer>
      {feed.seasonal !== "off" && (
        <SeasonalOverlay key={burst} tv={{ duration: feed.seasonal === "always" ? "always" : "short", mode: feed.seasonMode, intensity: feed.seasonIntensity }} />
      )}
    </div>
  );
}

function Welcome({ feed, now }: { feed: ScreenFeed; now: Date }) {
  const h = Number(now.toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }));
  const hello = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return (
    <div data-g="col" style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: "3vh", ["--g" as string]: "3vh" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the screen's own logo route */}
      <img src={feed.look.logoUrl} alt={feed.look.company} style={{ ...ABOVE_SNOW, height: "18vh", width: "auto", background: "#fff", padding: "2vh 3vh", borderRadius: 14 }} />
      <div style={{ fontSize: "7vh", fontWeight: 700 }}>{hello}</div>
      <div data-tvtime="" style={{ fontSize: "20vh", fontWeight: 200, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{time(now)}</div>
      <div data-tvdate="" style={{ fontSize: "4vh", color: "rgba(255,255,255,0.75)" }}>{longDate(now)}</div>
    </div>
  );
}

const MARK: Record<TvMark, { bg: string; ink: string }> = {
  in: { bg: "#1f7a4d", ink: "#e6f7ee" },
  out: { bg: "#b4690e", ink: "#fff4e0" },
  show: { bg: "#2f5fb3", ink: "#e9f0ff" },
  date: { bg: "rgba(255,255,255,0.14)", ink: "#fff" },
};
const panel: React.CSSProperties = { background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "1.4vh", padding: "2.4vh 1.6vw", minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column" };
const quiet: React.CSSProperties = { color: "rgba(255,255,255,0.55)" };

function Empty({ text }: { text: string }) {
  return <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "4vh", ...quiet }}>{text}</div>;
}

/** Up to `max` items, then "and N more". */
function Capped<T>({ items, max, render, size }: { items: T[]; max: number; render: (t: T, i: number) => React.ReactNode; size: string }) {
  return <>{items.slice(0, max).map(render)}{items.length > max && <div style={{ fontSize: size, marginTop: "1vh", ...quiet }}>and {items.length - max} more</div>}</>;
}

/** One show's box for a day: its name and venue, what it has on, and its performances with times. */
function Line({ l, big }: { l: TvLine; big: boolean }) {
  const chip = (what: string, mark: TvMark, key: string | number) => {
    const m = MARK[mark];
    return <span key={key} style={{ display: "inline-block", fontSize: big ? "2vh" : "1.6vh", fontWeight: 700, padding: "0.3vh 0.7vw", margin: "0.5vh 0.6vw 0 0", borderRadius: 999, background: m.bg, color: m.ink, whiteSpace: "nowrap" }}>{what}</span>;
  };
  return (
    <div data-g="row" style={{ display: "flex", gap: "1vw", ["--g" as string]: "1vw", padding: big ? "1.2vh 0" : "0.7vh 0", borderBottom: "1px solid rgba(255,255,255,0.07)", opacity: l.pencil ? 0.65 : 1 }}>
      <span style={{ width: "0.5vh", alignSelf: "stretch", borderRadius: 4, background: l.color || "rgba(255,255,255,0.3)", flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: big ? "3.2vh" : "2.3vh", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.show}{l.pencil && <span style={{ fontWeight: 400, ...quiet }}> · pencil</span>}</span>
        {l.venue && <span style={{ display: "block", fontSize: big ? "2.1vh" : "1.6vh", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...quiet }}>{l.venue}</span>}
        {l.items.length > 0 && <span style={{ display: "block" }}>{l.items.map((it, i) => chip(it.dayOf ? `${it.what} · ${it.dayOf}` : it.what, it.mark, i))}</span>}
        {l.perf && (
          <span style={{ display: "block", marginTop: "0.5vh", fontSize: big ? "2.4vh" : "1.7vh", fontWeight: 600, color: "#9cc0ff" }}>
            <span style={{ ...quiet, fontWeight: 400 }}>Performances: </span>{l.perf}
          </span>
        )}
      </span>
    </div>
  );
}

function Today({ data }: { data: ScreenFeed["data"]["today"] }) {
  if (!data) return <Empty text="Today's shows didn't load. Trying again shortly." />;
  const summary = [data.ins && `${data.ins} get-in${data.ins > 1 ? "s" : ""}`, data.outs && `${data.outs} get-out${data.outs > 1 ? "s" : ""}`].filter(Boolean).join(" · ");
  return <Week days={data.days} summary={summary} nothing="Nothing on the schedule today" />;
}

type Day = { day: string; label: string; lines: TvLine[] };
/** Today big on the left, the rest of the week on the right. */
function Week({ days, summary, nothing, top }: { days: Day[]; summary: string; nothing: string; top?: React.ReactNode }) {
  const [today, ...rest] = days;
  return (
    <div style={{ height: "100%", display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: "2vw" }}>
      <section style={panel}>
        {top}
        <div data-g="row" style={{ display: "flex", alignItems: "baseline", gap: "1vw", ["--g" as string]: "1vw", marginBottom: "1.2vh" }}>
          <h2 style={{ fontSize: "4.4vh", fontWeight: 800, margin: 0 }}>Today</h2>
          {summary && <span style={{ fontSize: "2.6vh", ...quiet }}>{summary}</span>}
        </div>
        {today.lines.length ? <Capped items={today.lines} max={top ? 5 : 7} size="2.4vh" render={(l, i) => <Line key={i} l={l} big />} /> : <Empty text={nothing} />}
      </section>
      <section style={panel}>
        <h2 style={{ fontSize: "3.2vh", fontWeight: 800, margin: "0 0 1vh" }}>This week</h2>
        <div data-g="col" style={{ display: "flex", flexDirection: "column", gap: "1.2vh", ["--g" as string]: "1.2vh", minHeight: 0, overflow: "hidden" }}>
          {rest.filter(d => d.lines.length).length === 0 && <div style={{ fontSize: "2.6vh", ...quiet }}>Nothing else this week</div>}
          {rest.filter(d => d.lines.length).map(d => (
            <div key={d.day}>
              <div style={{ fontSize: "2vh", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", ...quiet }}>{d.label}</div>
              <Capped items={d.lines} max={3} size="1.8vh" render={(l, i) => <Line key={i} l={l} big={false} />} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Crew({ data }: { data: ScreenFeed["data"]["crew"] }) {
  if (!data) return <Empty text="Today's crew didn't load. Trying again shortly." />;
  const jobs = data.jobs;
  return (
    <div style={{ height: "100%", display: "grid", gridTemplateColumns: data.off.length ? "3fr 1fr" : "1fr", gap: "2vw" }}>
      <section style={{ ...panel, background: "transparent", border: "none", padding: 0 }}>
        <div style={{ fontSize: "3vh", marginBottom: "2vh", ...quiet }}>
          {jobs.length ? <><strong style={{ color: "#fff", fontSize: "4.4vh" }}>{data.people}</strong> {data.people === 1 ? "person" : "people"} out on <strong style={{ color: "#fff" }}>{jobs.length}</strong> {jobs.length === 1 ? "job" : "jobs"} today</> : "No one booked out today"}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, jobs.length))}, minmax(0, 1fr))`, gap: "1.6vh 1.4vw", alignContent: "start", minHeight: 0, overflow: "hidden" }}>
          {jobs.slice(0, 9).map((j, i) => (
            <div key={i} style={{ ...panel, padding: "1.8vh 1.2vw" }}>
              <div style={{ fontSize: "2.6vh", fontWeight: 700, marginBottom: "0.8vh", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{j.label}</div>
              <Capped items={j.people} max={jobs.length > 3 ? 5 : 10} size="1.8vh" render={(p, k) => (
                <div key={k} style={{ fontSize: "2.2vh", padding: "0.3vh 0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", opacity: p.pencil ? 0.6 : 1 }}>
                  {p.name}{p.role && <span style={quiet}> · {p.role}</span>}{p.pencil && <span style={quiet}> (pencil)</span>}
                </div>
              )} />
            </div>
          ))}
        </div>
        {jobs.length > 9 && <div style={{ fontSize: "2vh", marginTop: "1.2vh", ...quiet }}>and {jobs.length - 9} more jobs</div>}
      </section>
      {data.off.length > 0 && (
        <section style={panel}>
          <h2 style={{ fontSize: "3.2vh", fontWeight: 800, margin: "0 0 1.2vh" }}>Off today</h2>
          <Capped items={data.off} max={12} size="1.8vh" render={(o, i) => (
            <div key={i} style={{ fontSize: "2.4vh", padding: "0.5vh 0" }}>{o.name}{o.note && <span style={quiet}> · {o.note}</span>}</div>
          )} />
        </section>
      )}
    </div>
  );
}

const dueText = (iso: string | null) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }) : "No date");

function Builds({ data }: { data: ScreenFeed["data"]["builds"] }) {
  if (!data) return <Empty text="The builds didn't load. Trying again shortly." />;
  if (!data.builds.length) return <Empty text="No builds on in the workshop" />;
  const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div style={{ height: "100%", display: "grid", gridTemplateColumns: data.leaving.length ? "3fr 1fr" : "1fr", gap: "2vw" }}>
      <section style={{ ...panel, background: "transparent", border: "none", padding: 0 }}>
        <div style={{ fontSize: "3vh", marginBottom: "1.6vh", ...quiet }}>
          <strong style={{ color: "#fff", fontSize: "4.4vh" }}>{data.builds.length}</strong> {data.builds.length === 1 ? "build" : "builds"} on
          {data.late > 0 && <> · <strong style={{ color: "#f87171" }}>{data.late} late</strong></>}
          {data.soon > 0 && <> · <strong style={{ color: "#fbbf24" }}>{data.soon} due this week</strong></>}
        </div>
        <div data-g="col" style={{ display: "flex", flexDirection: "column", gap: "1vh", ["--g" as string]: "1vh", minHeight: 0, overflow: "hidden" }}>
          <Capped items={data.builds} max={7} size="2vh" render={(b, i) => (
            <div key={i} style={{ ...panel, flexDirection: "row", alignItems: "center", gap: "1.4vw", padding: "1.4vh 1.4vw", borderColor: b.late ? "rgba(248,113,113,0.7)" : "rgba(255,255,255,0.1)", background: b.late ? "rgba(248,113,113,0.12)" : panel.background }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "2.8vh", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}><span style={{ ...quiet, fontWeight: 500 }}>{b.number}</span> {b.title}</div>
                {b.sub && <div style={{ fontSize: "1.9vh", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...quiet }}>{b.sub}</div>}
              </div>
              <div data-g="row" style={{ display: "flex", gap: "0.5vw", ["--g" as string]: "0.5vw", flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "45%" }}>
                {(b.open.length ? b.open : b.stage ? [b.stage] : []).slice(0, 4).map(st => (
                  <span key={st} style={{ fontSize: "1.8vh", fontWeight: 600, padding: "0.4vh 0.7vw", borderRadius: 999, background: "rgba(255,255,255,0.14)", whiteSpace: "nowrap" }}>{st}</span>
                ))}
              </div>
              <div style={{ width: "13vw", textAlign: "right", fontSize: "2.4vh", fontWeight: 700, color: b.late ? "#f87171" : b.soon ? "#fbbf24" : "rgba(255,255,255,0.8)" }}>
                {b.late ? "Late · " : ""}{dueText(b.due)}
              </div>
            </div>
          )} />
        </div>
      </section>
      {data.leaving.length > 0 && (
        <section style={panel}>
          <h2 style={{ fontSize: "3vh", fontWeight: 800, margin: "0 0 1.2vh" }}>Leaving the workshop</h2>
          <Capped items={data.leaving} max={8} size="1.8vh" render={(t, i) => (
            <div key={i} style={{ padding: "0.8vh 0", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
              <div style={{ fontSize: "2.2vh", fontWeight: 700 }}>{time(t.at)}</div>
              <div style={{ fontSize: "2vh", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.build}</div>
              <div style={{ fontSize: "1.8vh", ...quiet }}>Trailer {t.trailer}{t.haulier ? ` · ${t.haulier}` : ""}</div>
            </div>
          )} />
        </section>
      )}
    </div>
  );
}

function Yard({ data }: { data: ScreenFeed["data"]["yard"] }) {
  if (!data) return <Empty text="Yard and storage didn't load. Trying again shortly." />;
  const tile = (label: string, c: { total: number; used: number }) => (
    <div style={{ flex: 1, background: "rgba(255,255,255,0.08)", borderRadius: "1.2vh", padding: "1.4vh 1.2vw" }}>
      <div style={{ fontSize: "1.9vh", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", ...quiet }}>{label}</div>
      <div style={{ fontSize: "3.4vh", fontWeight: 800 }}>{c.used} <span style={{ fontSize: "2.2vh", fontWeight: 500, ...quiet }}>of {c.total} in use · {c.total - c.used} free</span></div>
    </div>
  );
  const top = (data.yard || data.unit2) ? (
    <div data-g="row" style={{ display: "flex", gap: "1vw", ["--g" as string]: "1vw", marginBottom: "2vh" }}>
      {data.yard && tile("Yard containers", data.yard)}
      {data.unit2 && tile("Unit 2", data.unit2)}
    </div>
  ) : null;
  const n = data.days[0].lines.length;
  return <Week days={data.days} summary={n ? `${n} going in or out` : ""} nothing="Nothing going in or out today" top={top} />;
}

function Announcement({ data }: { data: ScreenFeed["data"]["announcement"] }) {
  if (!data) return <Empty text="No announcement" />;
  const len = data.text.length;
  const size = len < 60 ? "8vh" : len < 140 ? "6vh" : "4.6vh";
  const when = data.at ? new Date(data.at).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <div data-g="col" style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 6vw", gap: "4vh", ["--g" as string]: "4vh" }}>
      <div style={{ fontSize: "2.6vh", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.2em", color: "#fbbf24" }}>Announcement</div>
      <div style={{ fontSize: size, fontWeight: 700, lineHeight: 1.25, overflowWrap: "anywhere" }}>{data.text}</div>
      {(data.by || when) && <div style={{ fontSize: "2.6vh", ...quiet }}>{[data.by, when].filter(Boolean).join(" · ")}</div>}
    </div>
  );
}

const ddmmm = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

function Hs({ data }: { data: ScreenFeed["data"]["hs"] }) {
  if (!data) return <Empty text="H&S didn't load. Trying again shortly." />;
  const days = data.daysSinceAccident;
  const good = days === null || days >= 30;
  return (
    <div style={{ height: "100%", display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: "2vw" }}>
      <section style={{ ...panel, alignItems: "center", justifyContent: "center", textAlign: "center", gap: "1.5vh", background: good ? "rgba(74,222,128,0.1)" : "rgba(251,191,36,0.1)", borderColor: good ? "rgba(74,222,128,0.4)" : "rgba(251,191,36,0.4)" }}>
        {days === null ? (
          <div style={{ fontSize: "5vh", fontWeight: 800 }}>No accidents on record</div>
        ) : (
          <>
            <div style={{ fontSize: "22vh", fontWeight: 800, lineHeight: 1, color: good ? "#4ade80" : "#fbbf24", fontVariantNumeric: "tabular-nums" }}>{days}</div>
            <div style={{ fontSize: "4vh", fontWeight: 700 }}>{days === 1 ? "day" : "days"} since the last accident</div>
          </>
        )}
        <div style={{ fontSize: "2.4vh", marginTop: "2vh", ...quiet }}>See something unsafe? Report it in the Hub or scan the incident QR code.</div>
      </section>
      <section data-g="col" style={{ display: "flex", flexDirection: "column", gap: "2vh", ["--g" as string]: "2vh", minHeight: 0 }}>
        <div data-g="row" style={{ display: "flex", gap: "1vw", ["--g" as string]: "1vw" }}>
          {[
            { n: data.open.length, label: data.open.length === 1 ? "open incident" : "open incidents", bad: data.open.length > 0 },
            { n: data.actionsOverdue, label: data.actionsOverdue === 1 ? "action overdue" : "actions overdue", bad: data.actionsOverdue > 0 },
            { n: data.checks.filter(c => c.overdue).length, label: "checks overdue", bad: data.checks.some(c => c.overdue) },
          ].map(t => (
            <div key={t.label} style={{ ...panel, flex: 1, padding: "1.6vh 1.2vw" }}>
              <div style={{ fontSize: "5vh", fontWeight: 800, color: t.bad ? "#f87171" : "#4ade80" }}>{t.n}</div>
              <div style={{ fontSize: "2vh", ...quiet }}>{t.label}</div>
            </div>
          ))}
        </div>
        <div style={{ ...panel, flex: 1 }}>
          <h2 style={{ fontSize: "3vh", fontWeight: 800, margin: "0 0 1vh" }}>Checks due this week</h2>
          {data.checks.length === 0 ? <div style={{ fontSize: "2.4vh", ...quiet }}>None due</div> : (
            <Capped items={data.checks} max={7} size="1.8vh" render={(c, i) => (
              <div key={i} data-g="row" style={{ display: "flex", gap: "1vw", ["--g" as string]: "1vw", alignItems: "baseline", padding: "0.8vh 0", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: "2.4vh", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}{c.place && <span style={{ fontWeight: 400, ...quiet }}> · {c.place}</span>}</span>
                <span style={{ fontSize: "2.2vh", fontWeight: 700, color: c.overdue || c.failed ? "#f87171" : "rgba(255,255,255,0.8)" }}>{c.failed ? "Failed · " : c.overdue ? "Overdue · " : ""}{ddmmm(c.due)}</span>
              </div>
            )} />
          )}
          {data.open.length > 0 && <>
            <h2 style={{ fontSize: "3vh", fontWeight: 800, margin: "2vh 0 1vh" }}>Open incidents</h2>
            <Capped items={data.open} max={4} size="1.8vh" render={(o, i) => (
              <div key={i} style={{ fontSize: "2.2vh", padding: "0.5vh 0" }}>{o.kind}<span style={quiet}> · {ddmmm(o.when)}{o.where ? ` · ${o.where}` : ""}{o.investigating ? " · being looked into" : ""}</span></div>
            )} />
          </>}
        </div>
      </section>
    </div>
  );
}

function WhatsNew({ data }: { data: ScreenFeed["data"]["whatsnew"] }) {
  if (!data?.length) return <Empty text="Nothing new in the Hub lately" />;
  return (
    <div style={{ height: "100%", display: "grid", gridTemplateColumns: data.length > 1 ? "1fr 1fr" : "1fr", gridAutoRows: "minmax(0, 1fr)", gap: "2vh 2vw" }}>
      {data.map((n, i) => (
        <section key={i} style={panel}>
          <div style={{ fontSize: "1.9vh", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", ...quiet }}>New in the Hub · {ddmmm(n.when)}</div>
          <div style={{ fontSize: "3.4vh", fontWeight: 800, margin: "0.8vh 0 1.2vh" }}>{n.title}</div>
          <div style={{ fontSize: "2.3vh", lineHeight: 1.4, color: "rgba(255,255,255,0.82)", overflow: "hidden" }}>{n.summary}</div>
        </section>
      ))}
    </div>
  );
}

function Needs({ data }: { data: ScreenFeed["data"]["needs"] }) {
  if (!data?.length) return <Empty text="Nothing needs anyone right now" />;
  return (
    <div data-g="col" style={{ height: "100%", display: "flex", flexDirection: "column", gap: "1.2vh", ["--g" as string]: "1.2vh" }}>
      <div style={{ fontSize: "3vh", marginBottom: "0.8vh", ...quiet }}><strong style={{ color: "#fff", fontSize: "4.4vh" }}>{data.length}</strong> {data.length === 1 ? "thing needs" : "things need"} the team</div>
      <Capped items={data} max={8} size="2vh" render={(n, i) => (
        <div key={i} style={{ ...panel, flexDirection: "row", alignItems: "center", gap: "1.4vw", padding: "1.4vh 1.4vw", borderColor: n.late ? "rgba(248,113,113,0.7)" : "rgba(255,255,255,0.1)", background: n.late ? "rgba(248,113,113,0.12)" : panel.background }}>
          <span style={{ width: "1.4vh", height: "1.4vh", borderRadius: 999, background: n.late ? "#f87171" : "#fbbf24", flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, fontSize: "2.8vh", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.text}</span>
          {n.sub && <span style={{ fontSize: "2.3vh", color: n.late ? "#f87171" : "rgba(255,255,255,0.75)", whiteSpace: "nowrap" }}>{n.sub}</span>}
        </div>
      )} />
    </div>
  );
}

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

function Money({ data }: { data: ScreenFeed["data"]["money"] }) {
  if (!data) return <Empty text="The money figures didn't load. Trying again shortly." />;
  const tiles = [
    { label: "Owed to us", value: gbp(data.owed), tone: "#fff" },
    { label: data.overdueCount === 1 ? "Overdue, 1 client" : `Overdue, ${data.overdueCount} clients`, value: gbp(data.overdue), tone: data.overdue > 0 ? "#f87171" : "#4ade80" },
    { label: "Paid in this month", value: gbp(data.paidThisMonth), tone: "#4ade80" },
    { label: data.billsWaiting === 1 ? "Bill waiting for approval" : "Bills waiting for approval", value: String(data.billsWaiting), tone: data.billsWaiting ? "#fbbf24" : "#fff" },
  ];
  return (
    <div data-g="col" style={{ height: "100%", display: "flex", flexDirection: "column", gap: "2vh", ["--g" as string]: "2vh" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "1vw" }}>
        {tiles.map(t => (
          <div key={t.label} style={{ ...panel, padding: "2vh 1.4vw" }}>
            <div style={{ fontSize: "5.4vh", fontWeight: 800, color: t.tone, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{t.value}</div>
            <div style={{ fontSize: "2.1vh", ...quiet }}>{t.label}</div>
          </div>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: data.overBudget.length ? "2fr 1fr" : "1fr", gap: "2vw" }}>
        <section style={panel}>
          <h2 style={{ fontSize: "3vh", fontWeight: 800, margin: "0 0 1.2vh" }}>Most overdue</h2>
          {data.late.length === 0 ? <div style={{ fontSize: "2.6vh", ...quiet }}>No one is late paying</div> : data.late.map((l, i) => (
            <div key={i} data-g="row" style={{ display: "flex", alignItems: "baseline", gap: "1vw", ["--g" as string]: "1vw", padding: "1vh 0", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: "2.8vh", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.party}</span>
              <span style={{ fontSize: "2.2vh", color: l.days > 60 ? "#f87171" : "rgba(255,255,255,0.7)" }}>{l.days} days late</span>
              <span style={{ width: "12vw", textAlign: "right", fontSize: "2.8vh", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{gbp(l.amount)}</span>
            </div>
          ))}
        </section>
        {data.overBudget.length > 0 && (
          <section style={panel}>
            <h2 style={{ fontSize: "3vh", fontWeight: 800, margin: "0 0 1.2vh" }}>Shows over budget</h2>
            <Capped items={data.overBudget} max={8} size="1.8vh" render={(n, i) => (
              <div key={i} data-g="row" style={{ fontSize: "2.4vh", padding: "0.6vh 0", display: "flex", alignItems: "center", gap: "0.8vw", ["--g" as string]: "0.8vw" }}>
                <span style={{ width: "1.2vh", height: "1.2vh", borderRadius: 999, background: "#f87171", flexShrink: 0 }} />{n}
              </div>
            )} />
          </section>
        )}
      </div>
    </div>
  );
}

function Apps({ data }: { data: ScreenFeed["data"]["apps"] }) {
  if (!data) return <Empty text="The apps didn't answer. Trying again shortly." />;
  const income = data.apps.some(a => a.income !== null);
  const n = (v: number | null) => (v === null ? "–" : v.toLocaleString("en-GB"));
  const tiles = [
    { label: "Paying customers", value: n(data.paying), tone: "#fff" },
    { label: "On a trial", value: n(data.trial), tone: "#fff" },
    { label: "New this month", value: n(data.newThisMonth), tone: "#4ade80" },
    { label: "Waiting for us", value: n(data.waiting), tone: data.waiting ? "#fbbf24" : "#fff" },
    ...(income ? [{ label: "Monthly recurring income", value: data.recurring === null ? "–" : gbp(data.recurring), tone: "#4ade80" }] : []),
  ];
  return (
    <div data-g="col" style={{ height: "100%", display: "flex", flexDirection: "column", gap: "2vh", ["--g" as string]: "2vh" }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))`, gap: "1vw" }}>
        {tiles.map(t => (
          <div key={t.label} style={{ ...panel, padding: "2vh 1.4vw" }}>
            <div style={{ fontSize: "5.4vh", fontWeight: 800, color: t.tone, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{t.value}</div>
            <div style={{ fontSize: "2.1vh", ...quiet }}>{t.label}</div>
          </div>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: `repeat(${Math.min(data.apps.length, 5)}, minmax(0, 1fr))`, gap: "1vw" }}>
        {data.apps.map(a => {
          const light = a.building ? "rgba(255,255,255,0.3)" : a.up === true ? "#4ade80" : a.up === false ? "#f87171" : "#fbbf24";
          const state = a.building ? "Being built" : a.up === true ? "Up" : a.up === false ? "Down" : "Not connected";
          const row = (label: string, value: string, tone?: string) => (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "2.4vh", padding: "0.7vh 0", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
              <span style={quiet}>{label}</span><span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", color: tone }}>{value}</span>
            </div>
          );
          return (
            <section key={a.key} style={{ ...panel, borderTop: `0.6vh solid ${a.colour}`, opacity: a.building ? 0.55 : 1 }}>
              <div style={{ fontSize: "3.4vh", fontWeight: 800, marginBottom: "0.6vh" }}>{a.name}</div>
              <div data-g="row" style={{ display: "flex", alignItems: "center", gap: "0.6vw", ["--g" as string]: "0.6vw", fontSize: "2.4vh", marginBottom: "1.4vh" }}>
                <span style={{ width: "1.6vh", height: "1.6vh", borderRadius: 999, background: light, boxShadow: a.up === false ? "0 0 1.2vh #f87171" : "none" }} />
                <span style={{ fontWeight: 600 }}>{state}</span>
                {a.errors24h ? <span style={{ ...quiet, fontSize: "2vh" }}>· {a.errors24h} errors today</span> : null}
              </div>
              {!a.building && !a.connected && <div style={{ fontSize: "2.1vh", ...quiet }}>No figures from this app right now</div>}
              {!a.building && a.connected && <>
                {row("Paying", n(a.paying))}
                {row("Trials", n(a.trial))}
                {row("New this month", n(a.newThisMonth), a.newThisMonth ? "#4ade80" : undefined)}
                {row("Waiting for us", n(a.waiting), a.waiting ? "#fbbf24" : undefined)}
                {a.income && <>
                  {row("Recurring", a.income.recurring === null ? "–" : gbp(a.income.recurring))}
                  {row("Paid this month", gbp(a.income.paid ?? 0), "#4ade80")}
                  {a.income.failed > 0 && row("Failed payments", String(a.income.failed), "#f87171")}
                </>}
              </>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
