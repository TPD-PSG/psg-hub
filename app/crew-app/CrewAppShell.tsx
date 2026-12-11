"use client";

// Crew app (stage 3a, 7 Dec 2026): the phone frame. Light, big tap targets, the bottom bar fixed to
// the foot of the screen (clear of the phone's home bar).
import Link from "next/link";
import { usePathname } from "next/navigation";
import AppButtons from "@/components/AppButtons";
import type { AppName, StoreLinks } from "@/lib/appSwitchoverCore";

type Switchover = { mode: "warn" | "off"; offFrom: string | null; apps: AppName[]; links: StoreLinks };
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export const crewUi = {
  page: { minHeight: "100vh", background: "#f4f5f7", color: "#1a1d21", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif" } as React.CSSProperties,
  card: { background: "#fff", border: "1px solid #dfe2e7", borderRadius: 12, padding: 16 } as React.CSSProperties,
  label: { fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5f626a", margin: "0 0 4px" } as React.CSSProperties,
  muted: { color: "#5f626a" } as React.CSSProperties,
  navy: "#0d1266",
};

const TABS = [
  { href: "/crew-app", label: "Shifts", icon: "M4 6h16M4 12h16M4 18h10" },
  { href: "/crew-app/earnings", label: "Earnings", icon: "M12 3v18M17 7.5C17 5.6 14.8 4.5 12 4.5S7 5.7 7 7.8c0 4.7 10 2.4 10 7.2 0 2.2-2.3 3.5-5 3.5s-5-1.2-5-3.2" },
  { href: "/crew-app/expenses", label: "Expenses", icon: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6" },
  { href: "/crew-app/me", label: "Me", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0" },
];

export default function CrewAppShell({ children, switchover }: { children: React.ReactNode; switchover?: Switchover | null }) {
  const path = usePathname() ?? "";
  return (
    <div style={crewUi.page}>
      <header style={{ background: "#fff", borderBottom: `4px solid ${crewUi.navy}`, padding: "10px max(16px, env(safe-area-inset-left, 0px))", paddingTop: "calc(10px + env(safe-area-inset-top, 0px))", display: "flex", alignItems: "center", gap: 10, position: "sticky", top: 0, zIndex: 10 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a small static logo */}
        <img src="/psg-logo.png" alt="Production Solutions Group" style={{ height: 32, width: "auto" }} />
        <span style={{ fontWeight: 700, fontSize: 15, color: crewUi.navy }}>Crew</span>
      </header>
      <main style={{ maxWidth: 520, margin: "0 auto", padding: "16px max(16px, env(safe-area-inset-left, 0px)) calc(88px + env(safe-area-inset-bottom, 0px))" }}>
        {switchover?.mode === "off" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h1 style={{ margin: 0, fontSize: 22, color: crewUi.navy }}>Use the app</h1>
            <p style={{ margin: 0 }}>The crew pages have moved to the {switchover.apps.includes("tws") && !switchover.apps.includes("psg") ? "TWS Hub" : "PSG Hub"} app on your phone: your shifts, offers, hotels, times, expenses and pay. Sign in with your Hub email; we email you a code.</p>
            <AppButtons apps={switchover.apps} links={switchover.links} light />
          </div>
        ) : (
          <>
            {switchover?.mode === "warn" && (
              <div role="status" style={{ ...crewUi.card, borderColor: crewUi.navy, marginBottom: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                <strong style={{ color: crewUi.navy }}>Use the app</strong>
                <span style={{ fontSize: 14 }}>{`Everything here is now in the app on your phone${switchover.offFrom ? `, and these pages stop working on ${longDay(switchover.offFrom)}` : ""}.`}</span>
                <AppButtons apps={switchover.apps} links={switchover.links} light />
              </div>
            )}
            {children}
          </>
        )}
      </main>
      {switchover?.mode !== "off" && <nav aria-label="Crew app" style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "#fff", borderTop: "1px solid #dfe2e7", display: "flex", justifyContent: "center", paddingBottom: "env(safe-area-inset-bottom, 0px)", zIndex: 10 }}>
        {TABS.map(t => {
          const on = t.href === "/crew-app" ? path === "/crew-app" || path.startsWith("/crew-app/shift") : path.startsWith(t.href);
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} style={{ flex: "1 1 0", maxWidth: 140, minHeight: 60, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, textDecoration: "none", color: on ? crewUi.navy : "#5f626a", fontWeight: on ? 700 : 500, fontSize: 13 }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 2.4 : 1.8} strokeLinecap="round" aria-hidden="true"><path d={t.icon} /></svg>
              {t.label}
            </Link>
          );
        })}
      </nav>}
    </div>
  );
}
