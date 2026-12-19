"use client";

// The frame around every page in a company space: night-dark top bar with an accent rule and
// the company's logo, a dark sidebar of the space's own tools, and "Shared with PSG" links.
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import LessonBanner from "@/components/LessonBanner";
import NotificationBell from "@/components/NotificationBell";
import HelpLink from "@/components/HelpLink";
import UserNav from "@/components/UserNav";
import SpaceNavIcon from "@/components/SpaceNavIcon";
import type { SpaceTheme } from "@/lib/spaces";
import { appsDevNav, appsSpaceNav } from "@/lib/appsSpaceNav";
import { APPS } from "@/lib/appsFeedCore";

const capsFont = "var(--tws-caps-font), var(--tws-font), sans-serif";

// staff = PSG staff (admin or member). Anyone else in the space (freelancers) gets My work and the
// shared pages only (freelancer logins, 27 Nov 2026).
// appsManage: in an Apps space, may this person act in the apps (shows New account in the menu)
// materials: a freelancer with the Materials & kit tick also gets that page (15 Dec 2026)
// appsPinned: in an Apps space, the apps pinned to the menu (Apps development, 15 Dec 2026)
export default function SpaceShell({ space, staff = true, appsManage = false, materials = false, appsPinned = [], children }: { space: SpaceTheme; staff?: boolean; appsManage?: boolean; materials?: boolean; appsPinned?: { key: string; name: string }[]; children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const [menu, setMenu] = useState(false);
  const base = `/spaces/${space.slug}`;
  // A rentals space (PSG Rentals & Crew) shows rental kit and hires instead of the workshop's tools
  // An Apps space (13 Dec 2026): PSG's software, its own pages (only people with the Apps tick get this far)
  const own = space.kind === "apps" ? appsSpaceNav(base, appsManage) : staff && space.kind === "rentals" ? [
    { href: base, label: "Home" },
    { href: `${base}/hires`, label: "Hires" },
    { href: `${base}/availability`, label: "Availability" },
    { href: `${base}/warehouse`, label: "Warehouse" },
    { href: `${base}/kit`, label: "Kit" },
    { href: `${base}/stock`, label: "Stock" },
    { href: `${base}/repairs`, label: "Repairs" },
    { href: `${base}/packages`, label: "Packages" },
    { href: `${base}/reports`, label: "Reports" },
    { href: `${base}/rates`, label: "Rate card" },
    { href: `${base}/offers`, label: "Weekly offers" },
    { href: `${base}/friday-email`, label: "Friday email" },
    { href: `${base}/safety`, label: "Safety" },
    { href: `${base}/noticeboard`, label: "Noticeboard" },
    { href: `${base}/fun`, label: "Fun Corner" },
  ] : staff ? [
    // A workshop space's staff menu (TWS menu regroup, 17 Dec 2026): Home and My work on top, the rest in groups below
    { href: base, label: "Home" },
    { href: `${base}/my-work`, label: "My work" },
  ] : [
    { href: `${base}/my-work`, label: "My work" },
    ...(materials && space.kind !== "rentals" ? [{ href: `${base}/materials`, label: "Materials & kit" }] : []),
    { href: `${base}/safety`, label: "Safety" },
    { href: `${base}/noticeboard`, label: "Noticeboard" },
    { href: `${base}/fun`, label: "Fun Corner" },
  ];
  // Crewing (7 Dec 2026): the Rentals & Crew space is crewing's home. Its Crew page has the to-dos;
  // the rest are the Hub's crewing pages shown inside the space (app/spaces/[slug]/crew/*).
  const crewing = staff && space.kind === "rentals" ? [
    { href: `${base}/crew`, label: "Crew home" },
    { href: `${base}/crew/bookings`, label: "Crew bookings" }, { href: `${base}/crew/bookings/grid`, label: "Crew grid" },
    { href: `${base}/crew/people`, label: "Crew directory" }, { href: `${base}/crew/people?signups=1`, label: "Sign-ups" },
    { href: `${base}/crew/pay-rates`, label: "Pay rates and IR35" }, { href: `${base}/crew/expenses`, label: "Crew expenses" },
  ] : [];
  // Apps development (15 Dec 2026): All apps, the four groups and pinned apps, under their own headings
  const dev = space.kind === "apps" ? appsDevNav(base, appsPinned) : { dev: [], pinned: [] };
  // A workshop space (TWS menu regroup, 17 Dec 2026): its 21 pages in groups that fold, so the menu fits a laptop
  const workshop = space.kind !== "apps" && space.kind !== "rentals";
  const groups: [string, { href: string; label: string }[]][] = workshop && staff ? [
    ["BUILDS", [
      { href: `${base}/board`, label: "Build board" }, { href: `${base}/jobs`, label: "Build jobs" },
      { href: `${base}/quotes`, label: "Quotes" }, { href: `${base}/planner`, label: "Planner" },
      { href: `${base}/calendar`, label: "Workshop calendar" },
    ]],
    ["WORKSHOP", [
      { href: `${base}/workshop-crew`, label: "Who's in" }, { href: `${base}/tablet`, label: "Tablet mode" },
      { href: `${base}/materials`, label: "Materials & kit" },
      { href: `${base}/assets`, label: "Assets" }, // Assets stage 5 (15 Dec 2026): tool cage and company kit
      { href: `${base}/samples`, label: "Samples" }, { href: `${base}/safety`, label: "Safety" },
    ]],
    ["AFTER THE BUILD", [
      { href: `${base}/storage`, label: "Storage" }, { href: `${base}/aftercare`, label: "Aftercare" },
      { href: `${base}/lessons`, label: "Lessons" },
    ]],
    ["PEOPLE & MONEY", [
      { href: `${base}/staff`, label: "Staff" }, { href: `${base}/signups`, label: "Freelancer sign-ups" },
      { href: `${base}/tws-invoices`, label: "Freelancer invoices" },
    ]],
    ["TEAM", [
      { href: `${base}/noticeboard`, label: "Noticeboard" }, { href: `${base}/fun`, label: "Fun Corner" },
      { href: `${base}/roadmap`, label: "Roadmap" },
    ]],
  ] : [];
  const sections: [string, { href: string; label: string }[]][] = [...groups, ["CREWING", crewing], ["DEVELOPMENT", dev.dev], ["PINNED", dev.pinned]];
  const shared = [
    { href: "/tasks", label: "My tasks" }, { href: "/calendar", label: "Calendar" },
    { href: "/help", label: "Guides" }, { href: "/helpdesk", label: "Help desk" },
  ];
  const active = (href: string) => (href === base ? pathname === base : pathname.startsWith(href));
  const name = space.name.toUpperCase();

  // PSG's own look (Apps, Rentals & Crew, 16 Dec 2026): tighter, like the Hub's main menu, with readable headings.
  // A workshop space has the same tight rows since the regroup (17 Dec 2026), plus icons, folding groups and a search box.
  const psgLook = space.kind === "apps" || space.kind === "rentals";
  const itemPad = "py-1.5";
  // Folded groups, remembered per space in this browser; Shared with PSG starts folded in a workshop space
  const [shut, setShut] = useState<Record<string, boolean>>(workshop ? { "SHARED WITH PSG": true } : {});
  const [q, setQ] = useState("");
  const shutKey = `space-nav-shut:${space.slug}`;
  useEffect(() => {
    if (!workshop) return;
    try {
      const saved = localStorage.getItem(shutKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount (keeps server and client render the same)
      if (saved) setShut(JSON.parse(saved));
    } catch {}
  }, [workshop, shutKey]);
  const toggle = (title: string) => setShut(prev => {
    const next = { ...prev, [title]: !prev[title] };
    try { localStorage.setItem(shutKey, JSON.stringify(next)); } catch {}
    return next;
  });
  const search = workshop && staff;
  const needle = q.trim().toLowerCase();
  const match = (i: { label: string }) => !needle || i.label.toLowerCase().includes(needle);
  const iconName = (href: string) => href === base ? "home" : (href.split("?")[0].split("/").pop() ?? "");
  const head = { fontFamily: capsFont, fontSize: 11, letterSpacing: "0.3em", color: "var(--tws-nav-head, var(--tws-accent))" };
  const row = (i: { href: string; label: string }, on: boolean, onClick?: () => void) => (
    <Link key={i.href} href={i.href} onClick={onClick} aria-current={on ? "page" : undefined}
      className={`px-6 ${itemPad} text-sm no-underline flex items-center gap-2.5`} style={on
        ? { color: "var(--tws-bar-ink, #fff)", fontWeight: 700, background: "var(--tws-char-hi)", borderLeft: "4px solid var(--tws-accent)", paddingLeft: 20 }
        : { color: "var(--tws-nav-ink)" }}>
      {workshop && <SpaceNavIcon name={iconName(i.href)} color={on ? "var(--tws-accent-light)" : "var(--tws-night-muted)"} />}
      <span>{i.label}</span>
    </Link>
  );
  // A heading: a fold button in a workshop space, plain text elsewhere
  const heading = (title: string) => workshop ? (
    <button type="button" onClick={() => toggle(title)} aria-expanded={needle ? true : !shut[title]}
      className={`px-6 py-1 flex items-center justify-between text-left`} style={head}>
      <span>{title}</span>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"
        style={{ transform: needle || !shut[title] ? undefined : "rotate(-90deg)" }}><path d="M6 9l6 6 6-6" /></svg>
    </button>
  ) : <span className={`px-6 ${psgLook ? "pb-1" : "pb-2"}`} style={head}>{title}</span>;
  const isOpen = (title: string) => !workshop || !!needle || !shut[title];
  const ownShown = own.filter(match);
  const sectionsShown = sections.map(([title, items]) => [title, items.filter(match)] as [string, { href: string; label: string }[]]);
  const sharedShown = shared.filter(match);
  const nothing = !!needle && ownShown.length === 0 && sharedShown.length === 0 && sectionsShown.every(([, items]) => items.length === 0);
  const nav = (
    <nav aria-label={space.name} className={`flex flex-col ${workshop ? "gap-3.5" : "gap-4"} py-5 h-full`}>
      <span className="px-6 text-[15px] font-extrabold text-white">{space.name}</span>
      {search && (
        <label className="mx-4 flex items-center gap-2 rounded-md px-2.5 h-9" style={{ background: "var(--tws-char)" }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--tws-night-muted)" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <span className="sr-only">Find a page</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a page"
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13px] text-white placeholder:text-[var(--tws-night-muted)]" />
        </label>
      )}
      {ownShown.length > 0 && (
        <div className="flex flex-col">
          {ownShown.map(i => row(i, active(i.href), () => setMenu(false)))}
        </div>
      )}
      {sectionsShown.map(([title, items]) => items.length > 0 && (
        <div key={title} className="flex flex-col">
          {heading(title)}
          {isOpen(title) && items.map(i => {
            // The most specific match lights up (the grid, not Bookings; the directory, not Sign-ups)
            const path = i.href.split("?")[0];
            const best = items.map(x => x.href.split("?")[0]).filter(x => pathname === x || pathname.startsWith(`${x}/`)).sort((a, b) => b.length - a.length)[0];
            return row(i, path === best && !i.href.includes("?"), () => setMenu(false));
          })}
        </div>
      ))}
      {sharedShown.length > 0 && (
        <div className="flex flex-col">
          {heading("SHARED WITH PSG")}
          {isOpen("SHARED WITH PSG") && sharedShown.map(i => row(i, false))}
        </div>
      )}
      {nothing && <span className="px-6 text-[13px]" style={{ color: "var(--tws-night-muted)" }}>No page called that</span>}
      <Link href="/?all=1" className="mt-auto px-6 pt-4 flex items-center gap-2.5 text-[13px]" style={{ borderTop: "1px solid var(--tws-char-hi)", color: "var(--tws-nav-ink)" }}>
        <span aria-hidden="true">←</span>
        <span className="bg-white px-1 py-0.5 flex"><Image src="/psg-logo.png" alt="" width={34} height={22} className="object-contain" /></span>
        PSG Hub home
      </Link>
    </nav>
  );

  return (
    <div className="tws-shell min-h-screen flex flex-col" style={{ background: "var(--tws-ground)", color: "var(--tws-ink)" }}>
      {/* Top bar */}
      {/* Pushed below the phone's clock bar when the Hub is opened from the Home Screen, so the menu button can be tapped (19 Dec 2026) */}
      <header className="shrink-0 sticky top-0 z-40 flex items-center justify-between gap-3 px-3 sm:px-6"
        style={{ background: "var(--tws-night)", borderBottom: "4px solid var(--tws-accent)", paddingTop: "env(safe-area-inset-top, 0px)", height: "calc(4rem + env(safe-area-inset-top, 0px))" }}>
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={() => setMenu(m => !m)} aria-label="Open menu" aria-expanded={menu} className="md:hidden flex flex-col justify-center items-center w-10 h-10 gap-1.5">
            {[0, 1, 2].map(i => <span key={i} className="w-5 h-0.5" style={{ background: "var(--tws-nav-ink)" }} />)}
          </button>
          <Link href={base} className="flex items-center gap-3.5 min-w-0 no-underline">
            {space.kind === "rentals" || space.kind === "apps" ? (
              // Part of PSG itself: the PSG logo, as on the rest of the Hub
              <span className="bg-white px-2 py-1 flex shrink-0"><Image src="/psg-logo.png" alt="Production Solutions Group" width={56} height={36} className="object-contain" /></span>
            ) : space.logoUrl ? (
              <span className="flex px-2 py-1 shrink-0" style={{ background: "var(--tws-ground)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- served by our own API with a cache-busting version */}
                <img src={space.logoUrl} alt={space.name} className="h-9 w-auto max-w-[110px] object-contain" />
              </span>
            ) : (
              <span className="px-2 py-1 font-extrabold text-sm shrink-0" style={{ background: "var(--tws-accent)", color: "var(--tws-ink)" }}>{space.shortName ?? space.name}</span>
            )}
            <span className="hidden sm:block truncate" style={{ fontFamily: capsFont, fontSize: 12, letterSpacing: "0.3em", color: "var(--tws-bar-ink, var(--tws-accent-light))" }}>{name}</span>
          </Link>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <Link href="/?all=1" className="hidden sm:flex items-center gap-2 text-[13px]" style={{ color: "var(--tws-nav-ink)" }}>
            <span className="bg-white px-1 py-0.5 flex"><Image src="/psg-logo.png" alt="" width={30} height={20} className="object-contain" /></span>PSG Hub
          </Link>
          <HelpLink color="var(--tws-nav-ink)" />
          <NotificationBell />
          <UserNav />
        </div>
      </header>
      {/* An Apps space: the four apps' colours under the bar */}
      {space.kind === "apps" && <div className="flex h-1 shrink-0" aria-hidden>{APPS.map(a => <span key={a.key} className="flex-1" style={{ background: a.colour }} />)}</div>}

      <div className="flex flex-1 min-h-0">
        <aside className={`${pathname === `${base}/tablet` ? "hidden" : "hidden md:block"} w-[240px] shrink-0`} style={{ background: "var(--tws-night)" }}>
          <div className="sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto">{nav}</div>{/* the menu scrolls on its own (17 Dec 2026) */}
        </aside>
        {menu && (
          <div className="md:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="w-[260px] max-w-[85vw] h-full overflow-y-auto" style={{ background: "var(--tws-night)", paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>{nav}</div>
            <button type="button" aria-label="Close menu" className="flex-1" style={{ background: "rgba(0,0,0,0.5)" }} onClick={() => setMenu(false)} />
          </div>
        )}
        <main className="flex-1 min-w-0 flex flex-col">{space.kind !== "rentals" && space.kind !== "apps" && <LessonBanner slug={space.slug} />}{children}</main>
      </div>
    </div>
  );
}
