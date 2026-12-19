"use client";

import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useState, useEffect, Suspense, createContext, useContext } from "react";
import { useSteadyViewer } from "@/components/useSteadyViewer";
import { parsePerms, DEFAULT_HIDDEN_SECTIONS } from "@/lib/permissions";

// ── Mobile sidebar context ────────────────────────────────────────────────────

type MobileSidebarCtx = { open: boolean; setOpen: (v: boolean) => void };
const MobileSidebarContext = createContext<MobileSidebarCtx>({ open: false, setOpen: () => {} });
export function useMobileSidebar() { return useContext(MobileSidebarContext); }

export function MobileSidebarProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <MobileSidebarContext.Provider value={{ open, setOpen }}>
      {children}
    </MobileSidebarContext.Provider>
  );
}

// ── Types & data ──────────────────────────────────────────────────────────────

type NavItem = { label: string; href: string; section?: string };
type SectionDef = { title: string; backHref?: string; items: NavItem[] };

const STATIC_SECTIONS: Record<string, SectionDef> = {
  "/productions": {
    title: "Productions",
    items: [
      { label: "All Productions", href: "/productions" },
      { label: "Archived Productions", href: "/productions/archived" },
      { label: "New Production", href: "/productions/new" },
    ],
  },
  "/events": { title: "Events", items: [{ label: "All events", href: "/events" }] },
  "/calendar": {
    title: "Calendar",
    items: [{ label: "Calendar", href: "/calendar" }, { label: "Meeting polls", href: "/meeting-polls" }],
  },
  "/meeting-polls": {
    title: "Calendar",
    items: [{ label: "Calendar", href: "/calendar" }, { label: "Meeting polls", href: "/meeting-polls" }],
  },
  "/planner": {
    title: "Resource planning",
    items: [{ label: "Resource planner", href: "/planner" }, { label: "Holidays and leave", href: "/leave" }],
  },
  "/tv-screens": {
    title: "TV screens",
    items: [{ label: "My TV screens", href: "/tv-screens" }],
  },
  "/leave": {
    title: "Resource planning",
    items: [{ label: "Resource planner", href: "/planner" }, { label: "Holidays and leave", href: "/leave" }],
  },
  "/schedule": {
    title: "Schedule",
    items: [{ label: "All Productions", href: "/schedule" }],
  },
  "/haulage": {
    title: "Haulage",
    items: [{ label: "All Movements", href: "/haulage" }],
  },
  "/spaces": {
    title: "Company space",
    items: [{ label: "Space home", href: "" }, { label: "Build board", href: "/board" }, { label: "Jobs", href: "/jobs" }, { label: "PSG Hub home", href: "/?all=1" }],
  },
  "/jobs": {
    title: "Jobs",
    items: [{ label: "All Jobs", href: "/jobs" }],
  },
  "/hotels": {
    title: "Hotels",
    items: [{ label: "Hotel Directory", href: "/hotels" }],
  },
  "/venues": {
    title: "Venues",
    items: [{ label: "All Venues", href: "/venues" }, { label: "Fit check", href: "/fit-check" }, { label: "Map", href: "/map" }],
  },
  "/map": {
    title: "Map",
    items: [{ label: "Map", href: "/map" }, { label: "All Venues", href: "/venues" }, { label: "Hotels", href: "/hotels" }, { label: "Suppliers", href: "/suppliers" }],
  },
  "/fit-check": {
    title: "Venues",
    items: [{ label: "All Venues", href: "/venues" }, { label: "Fit check", href: "/fit-check" }],
  },
  "/approve-invoices": {
    title: "Invoices to approve",
    items: [{ label: "Invoices to approve", href: "/approve-invoices" }],
  },
  "/tasks": {
    title: "Tasks",
    items: [{ label: "All Tasks", href: "/tasks" }],
  },
  "/clients": {
    title: "Clients",
    items: [{ label: "All clients", href: "/clients" }],
  },
  "/bd": {
    title: "Business Development",
    items: [{ label: "Pipeline", href: "/bd" }, { label: "Quotes", href: "/bd/quotes" }],
  },
  "/tenders": {
    title: "Tenders and bids",
    items: [{ label: "Pipeline", href: "/tenders" }, { label: "Answer library", href: "/tenders/library" }, { label: "Results", href: "/tenders/results" }],
  },
  "/finance": {
    title: "Finance",
    items: [
      { label: "Sales Invoices", href: "/finance" },
      { label: "Purchase Invoices", href: "/finance?tab=purchase" },
      { label: "Purchase orders", href: "/finance?tab=pos" },
      { label: "Expenses", href: "/finance?tab=expenses" },
      { label: "Invoice To-Do", href: "/finance?tab=todo" },
      { label: "Match invoices", href: "/finance?tab=match" },
      { label: "Emailed invoices", href: "/finance?tab=emailed" },
      { label: "Invoices to approve", href: "/approve-invoices" },
      { label: "Payment runs", href: "/finance?tab=payruns" },
      { label: "Money owed", href: "/finance?tab=owed" },
      { label: "Aged debtors", href: "/finance?tab=debtors" },
      { label: "Aged creditors", href: "/finance?tab=creditors" },
      { label: "Cash flow", href: "/finance?tab=cashflow" },
      { label: "Inter-company", href: "/finance?tab=intercompany" },
      { label: "Sage 50 export", href: "/finance?tab=sage" },
      { label: "Crew expenses", href: "/crew-expenses" },
    ],
  },
  "/sales": {
    title: "Sales",
    items: [
      { label: "Brands", href: "/sales" },
      { label: "Tasks", href: "/sales?tab=tasks" },
    ],
  },
  "/fun": {
    title: "Fun",
    items: [{ label: "This is not a place of entertainment", href: "/fun" }],
  },
  "/roadmap": {
    title: "Roadmap",
    items: [{ label: "Roadmap", href: "/roadmap" }],
  },
  "/helpdesk": {
    title: "Help",
    items: [{ label: "Guides", href: "/help" }, { label: "What's new", href: "/whats-new" }, { label: "Help Desk", href: "/helpdesk" }],
  },
  "/whats-new": {
    title: "Help",
    items: [{ label: "Guides", href: "/help" }, { label: "What's new", href: "/whats-new" }, { label: "Help Desk", href: "/helpdesk" }],
  },
  "/help": {
    title: "Help",
    items: [{ label: "Guides", href: "/help" }, { label: "What's new", href: "/whats-new" }, { label: "Help Desk", href: "/helpdesk" }],
  },
  "/ask": {
    title: "Ask Me Anything",
    items: [{ label: "Ask Me Anything", href: "/ask" }],
  },
  "/suppliers": {
    title: "Supplier Register",
    items: [{ label: "All Suppliers", href: "/suppliers" }],
  },
  "/marketing": {
    title: "Marketing",
    items: [
      { label: "Overview", href: "/marketing" },
      { label: "Approvals", href: "/marketing?tab=approvals" },
      { label: "Posts", href: "/marketing?tab=posts" },
      { label: "Assets & rights", href: "/marketing?tab=assets" },
      { label: "Campaigns & leads", href: "/marketing?tab=campaigns" },
      { label: "Ads", href: "/marketing?tab=ads" },
      { label: "Email, Google & reviews", href: "/marketing?tab=email" },
      { label: "Competitors, PR & bids", href: "/marketing?tab=pr" },
      { label: "SEO", href: "/marketing?tab=seo" },
      { label: "Website briefs", href: "/marketing?tab=website" },
      { label: "Reports", href: "/marketing?tab=reports" },
      { label: "Brands, budgets & approvers", href: "/marketing?tab=brands" },
    ],
  },
  "/compliance": {
    title: "Compliance",
    items: [{ label: "Register", href: "/compliance" }],
  },
  "/health-safety": {
    title: "Health & Safety",
    items: [{ label: "Overview", href: "/health-safety" }, { label: "Policy and arrangements", href: "/health-safety/policy" }, { label: "Risk assessments", href: "/health-safety/risk-assessments" }, { label: "Show RAMS and CPPs", href: "/health-safety/show-rams" }, { label: "Training and tickets", href: "/health-safety/training" }, { label: "Inspections and checks", href: "/health-safety/checks" }, { label: "Incidents and actions", href: "/health-safety/incidents" }, { label: "Toolbox talks", href: "/health-safety/toolbox" }, { label: "My H&S", href: "/health-safety/me" }],
  },
  "/recruitment": {
    title: "Recruitment",
    items: [{ label: "Overview", href: "/recruitment" }, { label: "Jobs", href: "/recruitment/jobs" }, { label: "Applicants", href: "/recruitment/applicants" }, { label: "New starters", href: "/recruitment/starters" }, { label: "Talent pool", href: "/recruitment/pool" }, { label: "Reports", href: "/recruitment/reports" }, { label: "Job boards", href: "/recruitment/boards" }, { label: "Templates and approvers", href: "/recruitment/settings" }],
  },
  "/director": {
    title: "Director Dashboard",
    items: [{ label: "Overview", href: "/director" }],
  },
  "/admin": {
    title: "Admin",
    items: [
      { label: "Users", href: "/admin/users" },
      { label: "Hub Settings", href: "/admin/settings" },
      { label: "Terms", href: "/admin/terms" },
      { label: "What's new", href: "/admin/whats-new" },
      { label: "Audit log", href: "/admin/audit" },
      { label: "Personal data", href: "/admin/gdpr" },
      { label: "TV screens", href: "/admin/tv-screens" },
    ],
  },
  "/property": {
    title: "Cockshute Industrial Estate",
    items: [
      { label: "Overview", href: "/property", section: "Overview" },
      { label: "Maintenance", href: "/property?tab=Maintenance", section: "Maintenance" },
      { label: "Documents", href: "/property?tab=Documents", section: "Documents" },
      { label: "Contacts", href: "/property?tab=Contacts", section: "Contacts" },
      { label: "Keys & Alarms", href: "/property?tab=Keys+%26+Alarms", section: "Keys & Alarms" },
    ],
  },
};

const PRODUCTION_SECTIONS_ALL: NavItem[] = [
  { label: "Schedule", href: "", section: "schedule" },
  { label: "Tour Stops", href: "", section: "tour" },
  { label: "Budget", href: "", section: "budget" },
  { label: "Crew", href: "", section: "crew" },
  { label: "Accommodation", href: "", section: "accommodation" },
  { label: "Haulage", href: "", section: "haulage" },
  { label: "Production Schedules", href: "", section: "callsheets" },
  { label: "Advancing", href: "", section: "advancing" },
  { label: "Rider", href: "", section: "rider" },
  { label: "Contacts", href: "", section: "contacts" },
  { label: "Documents", href: "", section: "documents" },
  { label: "Links", href: "", section: "links" },
  { label: "Health & Safety", href: "", section: "hs" },
  { label: "Show Reports", href: "", section: "reports" },
  { label: "Tasks", href: "", section: "tasks" },
  { label: "Notes", href: "", section: "notes" },
  { label: "Meetings", href: "", section: "meetings" },
  { label: "Close-down", href: "", section: "closedown" },
];

const TOUR_ONLY_SECTIONS = new Set(["tour"]);


type CalProduction = { id: number; name: string; color: string };

const CAL_COLORS = [
  "#3b82f6", "#8b5cf6", "#10b981", "#f59e0b",
  "#ef4444", "#06b6d4", "#ec4899", "#84cc16",
];

const EVENT_TYPE_FILTERS = [
  { key: "key_date", label: "Key Dates", color: "#a78bfa" },
  { key: "tour_stop", label: "Tour Stops", color: "#38bdf8" },
  { key: "task", label: "Tasks", color: "#6b7280" },
  { key: "crew", label: "Crew booked", color: "#f472b6" },
  { key: "meeting", label: "Meetings", color: "#22c55e" },
  { key: "leave", label: "Holidays & leave", color: "#94a3b8" },
];

// ── Main sidebar inner ────────────────────────────────────────────────────────

function SidebarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  // the last role seen, so a moment's failed session check doesn't hide sections (13 Dec 2026)
  const steady = useSteadyViewer();
  const userRole: string = steady.role;
  const userPerms = parsePerms(steady.permissions);
  const hiddenSections = new Set<string>(
    userPerms.hiddenSections ?? DEFAULT_HIDDEN_SECTIONS[userRole] ?? []
  );
  const [collapsed, setCollapsed] = useState<boolean | null>(null);
  const [prodName, setProdName] = useState<string | null>(null);
  const [prodIsTour, setProdIsTour] = useState<boolean | null>(null);
  const [calProductions, setCalProductions] = useState<CalProduction[]>([]);
  const { open: mobileOpen, setOpen: setMobileOpen } = useMobileSidebar();

  useEffect(() => {
    try {
      const saved = localStorage.getItem("sidebar-collapsed");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount (keeps server and client render the same)
      setCollapsed(saved === "true");
    } catch {
      setCollapsed(false);
    }
  }, []);

  // Close mobile sidebar on navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname, searchParams, setMobileOpen]);

  function toggle() {
    setCollapsed(c => {
      try { localStorage.setItem("sidebar-collapsed", String(!c)); } catch {}
      return !c;
    });
  }

  const prodMatch = pathname.match(/^\/productions\/(\d+)/);
  const prodId = prodMatch?.[1] ?? null;
  // Events (19 Dec 2026): an event's own sections, from its summary (what this person's events role sees)
  const eventId = pathname.match(/^\/events\/(\d+)/)?.[1] ?? null;
  const [evMenu, setEvMenu] = useState<{ id: string; name: string; groups: { label: string; sections: { key: string; label: string }[] }[] } | null>(null);
  useEffect(() => {
    if (!eventId) return;
    fetch(`/api/event-records/${eventId}/summary`).then(r => (r.ok ? r.json() : null)).then(d => { if (d) setEvMenu({ id: eventId, name: d.name, groups: d.groups ?? [] }); }).catch(() => {});
  }, [eventId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the production name when leaving a production page
    if (!prodId) { setProdName(null); setProdIsTour(null); return; }
    // Lightweight endpoint: just name, tour flag and stops (the full production includes budget, crew, etc.)
    fetch(`/api/productions/${prodId}/summary`)
      .then(r => r.json())
      .then(d => { setProdName(d?.name ?? null); setProdIsTour(d?.isTour ?? false); })
      .catch(() => { setProdName(null); setProdIsTour(null); });
  }, [prodId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the calendar list when leaving the calendar
    if (pathname !== "/calendar") { setCalProductions([]); return; }
    fetch("/api/productions")
      .then(r => r.json())
      .then(d => {
        if (Array.isArray(d)) {
          setCalProductions(d.map((p: { id: number; name: string }, i: number) => ({
            id: p.id,
            name: p.name,
            color: CAL_COLORS[i % CAL_COLORS.length],
          })));
        }
      })
      .catch(() => {});
  }, [pathname]);

  const hiddenProdsParam = searchParams.get("hideProds") ?? "";
  const hiddenTypesParam = searchParams.get("hideTypes") ?? "";
  const hiddenProdIds = new Set(hiddenProdsParam ? hiddenProdsParam.split(",").map(Number) : []);
  const hiddenTypeKeys = new Set(hiddenTypesParam ? hiddenTypesParam.split(",") : []);

  function toggleCalProd(id: number) {
    const next = new Set(hiddenProdIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    const params = new URLSearchParams(searchParams.toString());
    if (next.size) params.set("hideProds", [...next].join(","));
    else params.delete("hideProds");
    router.replace(`/calendar?${params.toString()}`);
  }

  function toggleCalType(key: string) {
    const next = new Set(hiddenTypeKeys);
    if (next.has(key)) next.delete(key); else next.add(key);
    const params = new URLSearchParams(searchParams.toString());
    if (next.size) params.set("hideTypes", [...next].join(","));
    else params.delete("hideTypes");
    router.replace(`/calendar?${params.toString()}`);
  }

  function showAll() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("hideProds");
    params.delete("hideTypes");
    router.replace(`/calendar?${params.toString()}`);
  }

  let section: SectionDef | null = null;

  if (eventId && evMenu?.id === eventId) {
    const on = searchParams.get("section") ?? "overview";
    section = { title: evMenu.name, backHref: "/events", items: evMenu.groups.flatMap(g => g.sections).map(s => ({ label: s.label, href: `/events/${eventId}?section=${s.key}`, section: s.key, active: s.key === on } as NavItem & { active: boolean })) };
  } else if (prodId) {
    const visibleSections = PRODUCTION_SECTIONS_ALL.filter(s =>
      (prodIsTour === null || prodIsTour || !TOUR_ONLY_SECTIONS.has(s.section!)) &&
      (userRole === "admin" || !hiddenSections.has(s.section!))
    );
    section = {
      title: prodName ?? "Production",
      backHref: "/productions",
      items: visibleSections.map(s => ({
        ...s,
        href: `/productions/${prodId}?section=${s.section}`,
      })),
    };
    section = {
      ...section,
      items: section.items.map(item => ({
        ...item,
        active: item.section === (searchParams.get("section") ?? "schedule"),
      } as NavItem & { active: boolean })),
    };
  } else {
    const key = Object.keys(STATIC_SECTIONS).find(k => pathname.startsWith(k));
    section = key ? STATIC_SECTIONS[key] : null;
    // A company space's links point at that space
    if (key === "/spaces" && section) {
      const home = pathname.split("/").slice(0, 3).join("/");
      section = { ...section, items: section.items.map(i => (i.href === "" ? { ...i, href: home } : i.href === "/board" ? { ...i, href: `${home}/board` } : i)) };
    }
  }

  if (!section) return null;
  if (collapsed === null) return null;

  const currentSection = searchParams.get("section") ?? searchParams.get("tab") ?? null;

  function isActive(item: NavItem) {
    if (prodId) return item.section === (searchParams.get("section") ?? "schedule");
    if (item.section) return (currentSection ?? "Overview") === item.section;
    const itemPath = item.href.split("?")[0];
    return pathname === itemPath && !currentSection;
  }

  const sidebarContent = (isMobile: boolean) => (
    <>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-3.5 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
        {(!collapsed || isMobile) && (
          <span className="text-sm font-semibold text-white truncate pr-2">{section!.title}</span>
        )}
        {isMobile ? (
          <button
            onClick={() => setMobileOpen(false)}
            className="w-7 h-7 flex items-center justify-center rounded hover:bg-white/10 transition-colors shrink-0 text-lg"
            style={{ color: "var(--psg-muted)", marginLeft: collapsed ? "auto" : undefined }}
            title="Close"
          >
            ✕
          </button>
        ) : (
          <button
            onClick={toggle}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-white/10 transition-colors shrink-0 text-lg leading-none"
            style={{ color: "var(--psg-muted)", marginLeft: collapsed ? "auto" : undefined }}
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? "›" : "‹"}
          </button>
        )}
      </div>

      {/* Nav items */}
      <nav className="flex-1 py-2 overflow-y-auto overflow-x-hidden">
        {section!.items.map(item => {
          const active = isActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`flex items-center gap-2.5 px-3 py-2.5 text-sm transition-colors ${active ? "bg-white/10 text-white" : "hover:bg-white/5 hover:text-white"}`}
              style={{ color: active ? "white" : "var(--psg-muted)" }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: active ? "var(--psg-blue)" : "transparent", border: active ? "none" : "1px solid currentColor", opacity: active ? 1 : 0.4 }}
              />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}

        {/* Calendar production filters */}
        {pathname === "/calendar" && (!collapsed || isMobile) && calProductions.length > 0 && (
          <>
            <div className="px-3 pt-4 pb-1 text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--psg-muted)" }}>Productions</div>
            {calProductions.map(p => {
              const on = !hiddenProdIds.has(p.id);
              return (
                <button key={p.id} onClick={() => toggleCalProd(p.id)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors hover:bg-white/5"
                  style={{ color: on ? "white" : "var(--psg-muted)" }}>
                  <span className="w-1.5 h-1.5 rounded-sm shrink-0 transition-opacity" style={{ backgroundColor: p.color, opacity: on ? 1 : 0.3 }} />
                  <span className="truncate">{p.name}</span>
                </button>
              );
            })}

            <div className="px-3 pt-4 pb-1 text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--psg-muted)" }}>Show</div>
            {EVENT_TYPE_FILTERS.map(t => {
              const on = !hiddenTypeKeys.has(t.key);
              return (
                <button key={t.key} onClick={() => toggleCalType(t.key)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors hover:bg-white/5"
                  style={{ color: on ? "white" : "var(--psg-muted)" }}>
                  <span className="w-1.5 h-1.5 rounded-sm shrink-0 transition-opacity" style={{ backgroundColor: t.color, opacity: on ? 1 : 0.3 }} />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}

            {(hiddenProdIds.size > 0 || hiddenTypeKeys.size > 0) && (
              <button onClick={showAll} className="w-full px-3 py-2 text-xs text-left transition-colors hover:text-white" style={{ color: "var(--psg-muted)" }}>
                Show all
              </button>
            )}
          </>
        )}
      </nav>

      {/* Back link */}
      <div className="p-3 border-t" style={{ borderColor: "var(--psg-card-border)" }}>
        {(!collapsed || isMobile) ? (
          <Link href={section!.backHref ?? "/"} className="flex items-center gap-1.5 text-xs hover:text-white transition-colors" style={{ color: "var(--psg-muted)" }}>
            ← {section!.backHref ? "Back" : "Home"}
          </Link>
        ) : (
          <Link href={section!.backHref ?? "/"} title={section!.backHref ? "Back" : "Home"} className="flex items-center justify-center hover:text-white transition-colors text-sm" style={{ color: "var(--psg-muted)" }}>←</Link>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="hidden md:flex shrink-0 flex-col border-r transition-[width] duration-200"
        style={{
          width: collapsed ? 44 : 220,
          backgroundColor: "var(--psg-card-bg)",
          borderColor: "var(--psg-card-border)",
          minHeight: "calc(100vh - 56px)",
        }}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile drawer backdrop */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/60"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile drawer */}
      <aside
        className={`md:hidden fixed top-0 left-0 z-50 flex flex-col border-r transition-transform duration-250 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
        style={{
          width: 260,
          height: "100dvh",
          backgroundColor: "var(--psg-card-bg)",
          borderColor: "var(--psg-card-border)",
        }}
      >
        {sidebarContent(true)}
      </aside>
    </>
  );
}

export default function Sidebar() {
  return (
    <Suspense>
      <SidebarInner />
    </Suspense>
  );
}
