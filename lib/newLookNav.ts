// The new look's navigation map (build brief, "Navigation map"): today's 30 home tiles as 11 sidebar
// items in four groups. Nothing is removed; pages with siblings are sub-items under one entry.
// Every route is unchanged. Items a person can't use are hidden, not greyed out.
// Browser-safe (used by the shell, the phone menu and search).
import { canAccess, parsePerms } from "./permissions.ts";
import { canUseEvents } from "./eventsCore.ts";

export type NavLink = { label: string; href: string; keywords?: string[] };
export type NavEntry = NavLink & { key: string; icon: string; count?: "tasks" | "productions" | "deals" | "finance" | "crew"; subs?: NavLink[]; match?: string[] };
export type NavGroup = { label: string | null; items: NavEntry[] };
type Viewer = { role: string; permissions?: string | null };

const staff = (v: Viewer) => v.role === "admin" || v.role === "member";

/** The full map, before anything is hidden. Icons are Lucide names. */
const MAP: { label: string | null; items: (NavEntry & { show: (v: Viewer, can: (m: string) => boolean) => boolean; subShow?: Record<string, (v: Viewer, can: (m: string) => boolean) => boolean> })[] }[] = [
  { label: null, items: [
    { key: "home", label: "Home", href: "/", icon: "Home", match: ["/"], show: () => true },
    { key: "tasks", label: "My tasks", href: "/tasks", icon: "CheckSquare", count: "tasks", keywords: ["tasks", "operations"], show: (v, can) => can("tasks") },
    { key: "approvals", label: "Approvals", href: "/approvals", icon: "Stamp", keywords: ["approve", "sign off", "waiting for me", "invoices", "holiday", "expenses"], show: v => staff(v) },
    { key: "mine", label: "My productions", href: "/productions?mine=1", icon: "Star", match: [], show: (v, can) => can("productions") },
  ] },
  { label: "Work", items: [
    { key: "productions", label: "Productions", href: "/productions", icon: "Clapperboard", count: "productions", match: ["/productions", "/venues", "/fit-check", "/hotels", "/haulage", "/map"],
      subs: [{ label: "Productions", href: "/productions", keywords: ["new production", "archived"] }, { label: "Venues", href: "/venues" }, { label: "Fit check", href: "/fit-check", keywords: ["venue fit", "will it fit"] }, { label: "Hotels", href: "/hotels" }, { label: "Map", href: "/map", keywords: ["venues near", "suppliers near", "where"] }, { label: "Haulage", href: "/haulage", keywords: ["trucks", "movements"] }],
      show: (v, can) => can("productions") || can("venues"),
      subShow: { "/productions": (v, can) => can("productions"), "/venues": (v, can) => can("venues"), "/fit-check": (v, can) => can("productions"), "/hotels": (v, can) => can("productions"), "/map": (v) => staff(v), "/haulage": (v, can) => staff(v) && can("productions") } },
    // Events (build plan, 18 Dec 2026): right below Productions, for people with Events in Admin › Users (and
    // Finance, who count as Finance for Events)
    { key: "events", label: "Events", href: "/events", icon: "Ticket", match: ["/events"], keywords: ["events", "festival", "conference", "awards", "exhibition", "wedding", "gala", "charity", "events team"],
      show: v => canUseEvents(v.role, v.permissions ?? null) },
    // Crew (replacing TeamTrack, 7 Dec 2026): the freelancer and crew directory, with sign-ups waiting as the count
    { key: "crew", label: "Crew", href: "/crew", icon: "HardHat", count: "crew", match: ["/crew"],
      subs: [{ label: "Crew home", href: "/crew/home", keywords: ["crewing", "crew to do", "who's working", "rentals and crew"] }, { label: "Crew directory", href: "/crew", keywords: ["freelancers", "crew", "people", "qualifications", "tickets"] }, { label: "Sign-ups", href: "/crew?signups=1", keywords: ["join", "join crew", "applications", "new crew"] }, { label: "Bookings", href: "/crew/bookings", keywords: ["crew booking", "book crew", "crew plan", "get-in", "get-out", "crew chief", "teamtrack", "job"] }, { label: "Crew grid", href: "/crew/bookings/grid", keywords: ["crew grid", "who is working", "availability", "clashes", "pencil", "confirmed", "rota"] }, { label: "Rates and IR35", href: "/crew/rates", keywords: ["rate card", "day rate", "pay rates", "overtime", "ir35", "half day"] }],
      show: (v, can) => staff(v) && (can("crew") || can("productions")) },
    // Resource planner and Holidays (resource planning, Dec 2026): every PSG staff login
    { key: "calendar", label: "Calendar and schedule", href: "/calendar", icon: "CalendarDays", match: ["/calendar", "/schedule", "/planner", "/leave", "/staff-hours", "/meeting-polls", "/tv-screens"],
      subs: [{ label: "Calendar", href: "/calendar" }, { label: "Schedule", href: "/schedule" }, { label: "Resource planner", href: "/planner", keywords: ["who's free", "clashes", "staff", "crew", "resources"] }, { label: "Holidays and leave", href: "/leave", keywords: ["holiday", "annual leave", "time off", "toil", "sickness", "sick"] }, { label: "Working hours", href: "/staff-hours", keywords: ["hours", "48 hours", "working time", "opt-out", "overtime"] }, { label: "Meeting polls", href: "/meeting-polls", keywords: ["poll", "find a time", "doodle", "vote", "when can everyone meet"] }, { label: "My TV screens", href: "/tv-screens", keywords: ["tv", "wall screen", "announcement", "notice", "display"] }],
      show: (v, can) => can("productions") || staff(v),
      subShow: { "/calendar": (v, can) => can("productions"), "/schedule": (v, can) => can("productions"), "/planner": v => staff(v), "/leave": v => staff(v), "/staff-hours": v => staff(v), "/meeting-polls": () => true, "/tv-screens": v => staff(v) } },
    { key: "jobs", label: "Jobs and quotes", href: "/jobs", icon: "BriefcaseBusiness", match: ["/jobs", "/bd/quotes"],
      subs: [{ label: "Jobs", href: "/jobs" }, { label: "Quotes", href: "/bd/quotes" }], show: v => staff(v),
      subShow: { "/bd/quotes": (v, can) => staff(v) && can("bd") } },
    { key: "bd", label: "Business Development", href: "/bd", icon: "Megaphone", count: "deals", match: ["/bd", "/sales"],
      subs: [{ label: "Pipeline", href: "/bd", keywords: ["deals", "opportunities", "bd"] }, { label: "Brands", href: "/sales" }, { label: "Sales tasks", href: "/sales?tab=tasks" }],
      show: (v, can) => can("bd") || can("sales"), subShow: { "/bd": (v, can) => can("bd"), "/sales": (v, can) => can("sales"), "/sales?tab=tasks": (v, can) => can("sales") } },
    // Clients (13 Dec 2026): their own section, out of Business Development; a client's page is /clients/[id]
    { key: "clients", label: "Clients", href: "/clients", icon: "Building2", match: ["/clients", "/bd/clients"],
      subs: [{ label: "All clients", href: "/clients", keywords: ["client", "customers", "companies", "billing", "target accounts"] }], show: (v, can) => staff(v) && can("bd") },
    // Tenders and bids (build brief, 4 Dec 2026): directors and BD; others reach the bids they're on by link
    { key: "tenders", label: "Tenders and bids", href: "/tenders", icon: "FileText", match: ["/tenders"], keywords: ["tender", "bid", "itt", "procurement"],
      subs: [{ label: "Pipeline", href: "/tenders", keywords: ["tenders"] }, { label: "Answer library", href: "/tenders/library", keywords: ["case studies", "bid cvs", "company profile", "library"] }, { label: "Results", href: "/tenders/results", keywords: ["won", "lost", "feedback", "win rate"] }], show: (v, can) => staff(v) && can("bd") },
  ] },
  { label: "Money", items: [
    { key: "finance", label: "Finance", href: "/finance", icon: "PoundSterling", count: "finance", match: ["/finance"],
      subs: [{ label: "Sales invoices", href: "/finance", keywords: ["invoices"] }, { label: "Purchase invoices", href: "/finance?tab=purchase" }, { label: "Purchase orders", href: "/finance?tab=pos", keywords: ["po", "pos", "purchase order", "approve po"] }, { label: "Expenses", href: "/finance?tab=expenses", keywords: ["receipts", "claims"] }, { label: "Invoice to-do", href: "/finance?tab=todo" }, { label: "Emailed invoices", href: "/finance?tab=emailed", keywords: ["inbox", "supplier invoices", "finance@", "project.invoices", "workshop.invoices"] }, { label: "Money owed", href: "/finance?tab=owed", keywords: ["debtors", "aged debt", "overdue", "chase", "credit control"] }, { label: "Cash flow", href: "/finance?tab=cashflow", keywords: ["forecast", "bank balance", "cashflow"] }, { label: "Inter-company", href: "/finance?tab=intercompany", keywords: ["psg tws", "recharge", "intercompany", "contra", "shared staff", "rent"] }, { label: "Crew expenses", href: "/crew-expenses", keywords: ["mileage", "train", "receipts", "recharge", "expenses sheet"] }],
      show: (v, can) => can("finance") },
  ] },
  { label: "Company", items: [
    // Storage (build plan, 9 Dec 2026): PSG's container yard and inside storage, its own section
    { key: "storage", label: "Storage", href: "/storage", icon: "Container", match: ["/storage"], keywords: ["containers", "yard", "storage", "site map", "bays", "racking", "cage"],
      subs: [{ label: "Site map", href: "/storage", keywords: ["yard plan", "containers", "inside spaces"] }], show: (v, can) => staff(v) && can("storage") },
    { key: "operations", label: "Operations", href: "/property", icon: "Wrench", match: ["/property", "/suppliers", "/compliance", "/assets"],
      subs: [{ label: "Cockshute Industrial Estate", href: "/property", keywords: ["property", "estate"] }, { label: "Compliance register", href: "/compliance", keywords: ["insurance", "accreditations"] }, { label: "Supplier register", href: "/suppliers", keywords: ["suppliers"] },
        // Assets (15 Dec 2026): company kit that isn't for hire, PSG and TWS, any staff login
        { label: "Assets", href: "/assets", keywords: ["assets", "asset register", "laptops", "phones", "it", "tools", "power tools", "machines", "ppe", "office kit", "fixed assets", "asset tag", "software", "subscriptions", "licences", "renewals", "seats", "out on shows", "get-out", "kit out", "stock check", "stocktake", "insurance", "insurance list", "sage", "fixed assets", "book value", "draft asset"] }],
      show: (v, can) => can("property") || can("suppliers") || staff(v),
      subShow: { "/property": (v, can) => can("property"), "/suppliers": (v, can) => can("suppliers"), "/compliance": v => staff(v), "/assets": v => staff(v) } },
    // Group Health & Safety (build plan, 10 Dec 2026): its own item, every staff login
    { key: "hs", label: "Health and safety", href: "/health-safety", icon: "ShieldCheck", match: ["/health-safety"], keywords: ["h&s", "health", "safety", "risk"],
      subs: [{ label: "Overview", href: "/health-safety", keywords: ["heat map", "risk", "needs you"] }, { label: "Policy and arrangements", href: "/health-safety/policy", keywords: ["h&s policy", "safety policy", "first aiders", "fire marshals", "assembly point", "read and sign", "organisation"] }, { label: "Risk assessments", href: "/health-safety/risk-assessments", keywords: ["risk assessment", "ra", "hazard", "control measures", "countersign"] }, { label: "Show RAMS and CPPs", href: "/health-safety/show-rams", keywords: ["rams", "show rams", "method statement", "cpp", "construction phase plan", "cdm", "show pack", "library"] }, { label: "Training and tickets", href: "/health-safety/training", keywords: ["tickets", "training", "matrix", "ipaf", "pasma", "first aid", "telehandler", "forklift", "expiring"] }, { label: "Inspections and checks", href: "/health-safety/checks", keywords: ["checks", "inspections", "fire alarm", "first aid kit", "loler", "pat", "yard", "walk-round", "log a check"] }, { label: "Incidents and actions", href: "/health-safety/incidents", keywords: ["incidents", "riddor", "near miss", "accident", "actions", "hazard", "report something"] }, { label: "Toolbox talks", href: "/health-safety/toolbox", keywords: ["toolbox", "toolbox talk", "briefing", "attendance"] }, { label: "My H&S", href: "/health-safety/me", keywords: ["my h&s", "report", "near miss", "my tickets", "first aider", "on site today", "read and sign"] }],
      show: v => staff(v) },
    // Recruitment (build plan, 10 Dec 2026): replaces Sage HR Recruitment for PSG and TWS; staff with the
    // Recruitment tick (15 Dec 2026)
    { key: "recruitment", label: "Recruitment", href: "/recruitment", icon: "UserPlus", match: ["/recruitment"], keywords: ["recruitment", "jobs", "hiring", "vacancies", "careers", "applicants", "sage hr"],
      subs: [{ label: "Overview", href: "/recruitment", keywords: ["hiring", "needs you", "approve a job"] }, { label: "Jobs", href: "/recruitment/jobs", keywords: ["job", "vacancy", "advert", "new job", "approval"] }, { label: "Applicants", href: "/recruitment/applicants", keywords: ["applicant", "candidate", "cv", "board", "disqualify", "export"] }, { label: "New starters", href: "/recruitment/starters", keywords: ["new starter", "onboarding", "starting", "payroll", "references", "right to work"] }, { label: "Talent pool", href: "/recruitment/pool", keywords: ["talent pool", "any job", "keep details"] }, { label: "Reports", href: "/recruitment/reports", keywords: ["days to hire", "source", "recruitment report"] }, { label: "Job boards", href: "/recruitment/boards", keywords: ["indeed", "linkedin", "job feed", "keeping rules", "sage import"] }, { label: "Templates and approvers", href: "/recruitment/settings", keywords: ["advert template", "approvers", "director approval"] }],
      show: (v, can) => staff(v) && can("recruitment") },
    { key: "marketing", label: "Marketing", href: "/marketing", icon: "Share2", match: ["/marketing"],
      subs: [{ label: "Overview", href: "/marketing" }, { label: "Approvals", href: "/marketing?tab=approvals" }, { label: "Posts", href: "/marketing?tab=posts" }, { label: "Assets & rights", href: "/marketing?tab=assets" }, { label: "Campaigns & leads", href: "/marketing?tab=campaigns" }, { label: "Ads", href: "/marketing?tab=ads" }, { label: "Email, Google & reviews", href: "/marketing?tab=email" }, { label: "Competitors, PR & bids", href: "/marketing?tab=pr" }, { label: "SEO", href: "/marketing?tab=seo" }, { label: "Website briefs", href: "/marketing?tab=website" }, { label: "Reports", href: "/marketing?tab=reports" }, { label: "Brands, budgets & approvers", href: "/marketing?tab=brands" }], show: (v, can) => can("marketing") },
    { key: "help", label: "Help and ideas", href: "/help", icon: "LifeBuoy", match: ["/help", "/roadmap", "/helpdesk", "/ask"],
      subs: [{ label: "Guides", href: "/help", keywords: ["how to", "manual", "help"] }, { label: "What's new", href: "/whats-new", keywords: ["new", "release notes", "updates", "changes"] }, { label: "Help desk", href: "/helpdesk", keywords: ["support", "ticket"] }, { label: "Ideas and roadmap", href: "/roadmap" }, { label: "Ask me anything", href: "/ask" }],
      show: () => true, subShow: { "/roadmap": (v, can) => can("roadmap"), "/ask": (v, can) => can("ask") } },
    // Fun Corner sits under Company (Toby, 28 Nov 2026)
    { key: "fun", label: "Fun Corner", href: "/fun", icon: "PartyPopper", match: ["/fun"], show: (v, can) => can("fun") },
    { key: "admin", label: "Admin", href: "/director", icon: "Settings", match: ["/director", "/admin"],
      subs: [{ label: "Director dashboard", href: "/director" }, { label: "Users", href: "/admin/users" }, { label: "Hub settings", href: "/admin/settings" }, { label: "What's new", href: "/admin/whats-new" }, { label: "Audit log", href: "/admin/audit" }, { label: "TV screens", href: "/admin/tv-screens" }], show: v => v.role === "admin" },
  ] },
];

/** The map for this person: only what they can use (a group with nothing left is dropped). */
export function navFor(viewer: Viewer): NavGroup[] {
  const perms = parsePerms(viewer.permissions ?? null);
  const can = (m: string) => canAccess(perms, m, viewer.role);
  return MAP.map(g => ({
    label: g.label,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- show is used by the filter above
    items: g.items.filter(i => i.show(viewer, can)).map(({ show, subShow, ...i }) => {
      const subs = i.subs?.filter(s => !subShow?.[s.href] || subShow[s.href](viewer, can));
      // The item opens its first sub-page this person can use
      return { ...i, href: subs?.length ? (subs.some(s => s.href === i.href) ? i.href : subs[0].href) : i.href, subs };
    }),
  })).filter(g => g.items.length);
}

/** Which item a page belongs to: an item whose link has a query ("?mine=1") when that query is
 *  on the page, else the longest path match ("/" only matches home). */
export function activeKey(groups: NavGroup[], pathname: string, search = ""): string | null {
  const here = new URLSearchParams(search);
  for (const g of groups) for (const i of g.items) {
    const [p, qs] = i.href.split("?");
    if (qs && p === pathname && [...new URLSearchParams(qs)].every(([k, v]) => here.get(k) === v)) return i.key;
  }
  let best: { key: string; len: number } | null = null;
  for (const g of groups) for (const i of g.items) for (const m of i.match ?? [i.href.split("?")[0]]) {
    const hit = m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(`${m}/`);
    if (hit && (!best || m.length > best.len)) best = { key: i.key, len: m.length };
  }
  return best?.key ?? null;
}

// Pages found by search but not in the sidebar's groups. PSG Apps (13 Dec 2026) is its own space (listed under
// Spaces once switched on in Admin › Hub settings); /apps takes you to it.
const SEARCH_ONLY: (NavLink & { show: (v: Viewer, can: (m: string) => boolean) => boolean })[] = [
  { label: "PSG Apps", href: "/apps", keywords: ["apps", "psg apps", "x-over", "stage door", "stagecycle", "nightrun", "stagestruck", "software", "subscriptions", "mrr", "app support", "customers", "failed payments", "new account"],
    show: (v, can) => staff(v) && can("apps") },
];

/** The search-only pages this person can use. */
export function searchExtras(viewer: Viewer): NavLink[] {
  const perms = parsePerms(viewer.permissions ?? null);
  const can = (m: string) => canAccess(perms, m, viewer.role);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- show is used by the filter
  return SEARCH_ONLY.filter(i => i.show(viewer, can)).map(({ show, ...i }) => i);
}

/** Every page in the map as searchable entries ("expenses" → Finance › Expenses), plus any search-only pages. */
export function navPages(groups: NavGroup[], extra: NavLink[] = []): { label: string; href: string; words: string }[] {
  return [...extra.map(e => ({ label: e.label, href: e.href, words: [e.label, ...(e.keywords ?? [])].join(" ").toLowerCase() })), ...groups.flatMap(g => g.items.flatMap(i => [
    { label: i.label, href: i.href, words: [i.label, ...(i.keywords ?? [])].join(" ").toLowerCase() },
    ...(i.subs ?? []).filter(s => s.label !== i.label).map(s => ({ label: `${i.label} › ${s.label}`, href: s.href, words: [s.label, ...(s.keywords ?? [])].join(" ").toLowerCase() })),
  ]))];
}

// The top of Tenders and bids (brief, "Section menu (top level)"): the pipeline, then the library's
// tabs (stage 2), and Results (stage 6). Find new and Calendar come later.
export const TENDER_TOP_GROUPS = [
  { label: "Tenders", sections: [{ key: "pipeline", label: "Pipeline" }] },
  { label: "Library", sections: [
    { key: "answers", label: "Answer library" }, { key: "cases", label: "Case studies" }, { key: "policies", label: "Policies and certificates" },
    { key: "profile", label: "Company profile" }, { key: "cvs", label: "CVs" },
  ] },
  { label: "Results", sections: [{ key: "results", label: "Won and lost" }, { key: "feedback", label: "Feedback" }] },
];

// A bid's sections (build brief): stage 1 has Overview and Go / no-go, stage 3 the buyer's documents
// and Questions, Forms, the Proposal and (stage 6) the Result; the submit checklist comes later.
export const TENDER_GROUPS = [
  { label: "Plan", sections: [{ key: "overview", label: "Overview" }, { key: "gonogo", label: "Go / no-go" }, { key: "documents", label: "Documents from buyer" }] },
  { label: "Respond", sections: [{ key: "questions", label: "Questions" }, { key: "forms", label: "Forms" }, { key: "proposal", label: "Proposal" }] },
  { label: "Result", sections: [{ key: "result", label: "Result" }] },
];

// A production's sections, grouped as in the brief (same ?section= values as today). A production
// opens on Overview in the new look (stage 5).
export const PRODUCTION_GROUPS = [
  { label: "Plan", sections: [{ key: "overview", label: "Overview" }, { key: "schedule", label: "Schedule" }, { key: "tour", label: "Tour stops" }, { key: "advancing", label: "Advancing" }, { key: "rider", label: "Rider" }, { key: "callsheets", label: "Production schedules" }] },
  { label: "People", sections: [{ key: "crew", label: "Crew" }, { key: "contacts", label: "Contacts" }, { key: "accommodation", label: "Accommodation" }] },
  { label: "Money", sections: [{ key: "budget", label: "Budget" }] },
  { label: "Logistics", sections: [{ key: "haulage", label: "Haulage" }] },
  { label: "Records", sections: [{ key: "documents", label: "Documents" }, { key: "links", label: "Links" }, { key: "hs", label: "Health and safety" }, { key: "reports", label: "Show reports" }, { key: "closedown", label: "Close-down" }] },
  { label: "Work", sections: [{ key: "tasks", label: "Tasks" }, { key: "notes", label: "Notes" }, { key: "meetings", label: "Meetings" }] },
];

