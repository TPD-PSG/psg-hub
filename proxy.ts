import { auth } from "@/auth";
import { NextResponse, type NextRequest } from "next/server";
import type { Session } from "next-auth";
import { appTokenFrom } from "@/lib/appAuthCore";
import { isReviewEmail } from "@/lib/appReviewCore";
import { sessionForAppToken } from "@/lib/appAuth";
import { parsePerms, canAccess, FINANCE_VIEW_ONLY_MESSAGE } from "@/lib/permissions";
import { canUseEvents, EVENTS_DOOR } from "@/lib/eventsCore";
import { crewMayOpen } from "@/lib/crewAppCore";
import { financeScopeDenied } from "@/lib/financeScope";

// Which module each API area belongs to. `read` lists modules that may also GET it
// (e.g. a production's budget picks a client from BD). "staff" = admin or member only.
type Rule = { prefixes: string[]; write: string[]; read?: string[]; staff?: boolean };
const PRODUCTION_AREAS = [
  "/api/productions", "/api/budget-lines", "/api/budget-expenses", "/api/call-sheets", "/api/call-sheet-entries",
  "/api/hotel-bookings", "/api/hotels", "/api/production-", "/api/show-reports", "/api/meetings", "/api/key-dates",
  "/api/hs-documents", "/api/tour-stops", "/api/events",
];
const RULES: Rule[] = [
  // The crew directory and crew pay days: the Crew area (replacing TeamTrack, 7 Dec 2026). Productions can still
  // read it, to pick people for a show.
  { prefixes: ["/api/crew"], write: ["crew"], read: ["crew", "productions"], staff: true },
  { prefixes: ["/api/staff-assignments", "/api/budget-reallocation", "/api/haulage"], write: ["productions"], staff: true },
  { prefixes: PRODUCTION_AREAS, write: ["productions"] },
  { prefixes: ["/api/bd-tasks", "/api/opportunities"], write: ["bd"] },
  // Quotes and jobs: BD work, PSG staff only (the routes check staff too)
  { prefixes: ["/api/quotes", "/api/quote-templates"], write: ["bd"], staff: true },
  // Jobs: any PSG staff can see them and log their own days; money is limited in the routes
  { prefixes: ["/api/jobs"], write: ["productions", "bd", "finance"], staff: true },
  { prefixes: ["/api/clients", "/api/client-notes", "/api/client-files"], write: ["bd"], read: ["bd", "productions"] }, // client notes and files (13 Dec 2026) as clients
  // Entities: read by BD, productions and finance; the routes themselves only let admins write
  { prefixes: ["/api/entities"], write: ["bd"], read: ["bd", "productions", "finance"] },
  { prefixes: ["/api/invoices", "/api/invoice-todos", "/api/finance", "/api/expenses"], write: ["finance"] },
  // Emailed invoices: Finance only, PSG staff (the routes check too)
  { prefixes: ["/api/emailed-invoices"], write: ["finance"], staff: true },
  { prefixes: ["/api/extract-invoice", "/api/spend-documents"], write: ["finance", "productions"] },
  { prefixes: ["/api/invoice-match"], write: ["finance", "productions"], staff: true },
  { prefixes: ["/api/sales"], write: ["sales"] },
  // Marketing: PSG staff with the Marketing section (6 Dec 2026); brands limit it further
  { prefixes: ["/api/marketing"], write: ["marketing"], staff: true },
  { prefixes: ["/api/roadmap"], write: ["roadmap"] },
  { prefixes: ["/api/property"], write: ["property"] },
  { prefixes: ["/api/suppliers"], write: ["suppliers"] },
  // Storage (9 Dec 2026): the container yard and inside spaces, PSG staff with Storage (the routes let only admins change the map)
  { prefixes: ["/api/storage"], write: ["storage"], staff: true },
  { prefixes: ["/api/fun"], write: ["fun"] },
  // Apps (13 Dec 2026): PSG's own software at a glance, staff with the Apps tick (the routes re-check from the database)
  { prefixes: ["/api/apps"], write: ["apps"], staff: true },
  // Ask Me Anything: the policy documents and the paid Q&A (clients don't have this module)
  { prefixes: ["/api/knowledge-docs"], write: ["ask"] },
  { prefixes: ["/api/tasks", "/api/task-lists"], write: ["tasks", "productions"] },
  { prefixes: ["/api/venues", "/api/venue-contacts", "/api/venue-documents"], write: ["venues"], read: ["venues", "productions"] },
];

// PSG-only areas with no section of their own (round 5 audit, 13 Dec 2026): their routes check who's
// asking too, but the door refuses client and freelancer logins first, so a loose route can't leak.
// (Areas clients, designers and workshop freelancers use, such as the spaces, builds and pieces, are left to their routes.)
const STAFF_AREAS = [
  "/api/admin", "/api/bd", "/api/intercompany", "/api/tenders", "/api/recruitment", "/api/invoice-approvals",
  "/api/coster-setup", "/api/costers", "/api/contacts", "/api/user-invites", "/api/staff-hours",
  "/api/compliance", "/api/compliance-documents", "/api/hotel-search", "/api/crew-expenses",
  "/api/assets", "/api/asset-files", "/api/asset-checks", "/api/asset-check-records", "/api/asset-issues", // Assets register (15 Dec 2026): any PSG or TWS staff login
];

// Upload size caps, checked before any route reads the body
const MB = 1024 * 1024;
function maxBodyBytes(pathname: string): number {
  if (pathname === "/api/users/me/avatar" || pathname.endsWith("/logo")) return 5 * MB;
  if (pathname === "/api/venues/import-pdfs") return 100 * MB; // several PDFs at once
  if (pathname === "/api/marketing/assets") return 200 * MB; // marketing photos and video (6 Dec 2026)
  if (pathname.startsWith("/api/integrations/")) return 1 * MB; // JSON only
  if (/^\/api\/productions\/\d+\/(documents|hs-documents)$/.test(pathname)) return 100 * MB; // drawings, packs
  return 25 * MB;
}

function moduleDenied(pathname: string, method: string, user: { role?: string; email?: string | null; permissions?: string | null }): boolean {
  const role = user.role ?? "member";
  if (role === "admin") return false;
  // The store reviewers' sample logins (phone apps stage 9) never open a Hub section or the people lists:
  // only their own sample work
  const reviewer = !!user.email && isReviewEmail(user.email);
  if (reviewer && ["/api/users", "/api/search"].some(p => pathname === p || pathname.startsWith(p + "/"))) return true;
  if (role !== "member" && STAFF_AREAS.some(p => pathname === p || pathname.startsWith(p + "/"))) return true;
  const rule = RULES.find(r => r.prefixes.some(p => pathname === p || pathname.startsWith(p.endsWith("-") ? p : p + "/")));
  if (!rule) return false;
  if (reviewer) return true;
  if (rule.staff && role !== "member") return true;
  const perms = parsePerms(user.permissions);
  const allowed = method === "GET" || method === "HEAD" ? (rule.read ?? rule.write) : rule.write;
  return !allowed.some(m => canAccess(perms, m, role));
}

// Events (19 Dec 2026): someone with Events but not Productions still opens an event's shared sections
// (schedule, crew, contacts, budget, haulage), which use the production APIs. The door lets them through
// marked with EVENTS_DOOR, and lib/access lets a marked request into an event's production only.
const EVENT_DOOR_AREAS = [...PRODUCTION_AREAS, "/api/staff-assignments", "/api/budget-reallocation", "/api/haulage"];
function eventsDoor(pathname: string, user: { role?: string; permissions?: string | null }): boolean {
  if (!EVENT_DOOR_AREAS.some(p => pathname === p || pathname.startsWith(p.endsWith("-") ? p : p + "/"))) return false;
  return canUseEvents(user.role, user.permissions ?? null);
}

// Finance "view only" (6 Dec 2026): looks and downloads, never changes. Expense claims are left out
// so they can still put in their own (the expense routes check the rest).
const FINANCE_WRITES = ["/api/invoices", "/api/invoice-todos", "/api/finance", "/api/emailed-invoices", "/api/invoice-import"]; // budget matching is shows work too, so not here
function financeViewOnlyWrite(pathname: string, method: string, user: { role?: string; permissions?: string | null }): boolean {
  if (method === "GET" || method === "HEAD" || user.role !== "member") return false;
  if (!FINANCE_WRITES.some(p => pathname === p || pathname.startsWith(p + "/"))) return false;
  const perms = parsePerms(user.permissions);
  return !!perms.financeViewOnly && perms.modules.includes("finance");
}

// Next 16 "proxy" (formerly middleware): runs before every request, on the Node.js runtime
type ProxyReq = NextRequest & { auth: Session | null };
function handle(req: ProxyReq) {
  const isLoggedIn = !!req.auth;
  const { pathname } = req.nextUrl;

  if (req.method !== "GET" && req.method !== "HEAD" && pathname.startsWith("/api/")) {
    const len = Number(req.headers.get("content-length") ?? 0);
    const max = maxBodyBytes(pathname);
    // A body sent in chunks states no size, so the cap above can't see it: refuse it (browsers
    // always send the size; audit round 2)
    if (!req.headers.get("content-length") && /chunked/i.test(req.headers.get("transfer-encoding") ?? "")) {
      return NextResponse.json({ error: "Send the request with its size" }, { status: 411 });
    }
    if (len > max) {
      return NextResponse.json({ error: `File too large (max ${Math.round(max / MB)} MB)` }, { status: 413 });
    }
  }

  // Routes that guard themselves: invite links (token), cron jobs (shared secret),
  // Night Run and x-over venue sync (bearer tokens, checked in lib/night-run-sync.ts and lib/xover-sync.ts)
  const selfGuarded =
    pathname.startsWith("/invite/") ||
    pathname.startsWith("/api/integrations/night-run/") ||
    pathname.startsWith("/api/integrations/x-over/") ||
    pathname.startsWith("/api/integrations/directory/") /* venue directory link for every app (bearer token per app, lib/venueDirectoryApi.ts) */ ||
    pathname.startsWith("/api/integrations/stage-door/") /* Stage Door people feed (STAGE_DOOR_SYNC_TOKEN, lib/stageDoorFeed.ts) */ ||
    pathname.startsWith("/api/invites/") ||
    pathname === "/api/notify/daily" ||
    pathname.startsWith("/api/marketing/picture/") /* Instagram fetches the picture: signed one-hour link, checked in the route */ ||
    pathname === "/api/show-reports/mail-webhook" /* Microsoft 365: checks our secret itself (lib/mailWatch) */ ||
    pathname === "/api/backup";
  if (selfGuarded) return NextResponse.next();

  // TWS's own sign-in page (4 Dec 2026): open to everyone; anyone already signed in goes to the TWS home
  if (pathname === "/tws") return isLoggedIn ? NextResponse.redirect(new URL("/spaces/tws", req.url)) : NextResponse.next();

  // Already signed in: the sign-in page goes straight on to the Hub (roadmap, 30 Nov)
  if (pathname === "/login" && isLoggedIn) {
    const back = req.nextUrl.searchParams.get("callbackUrl");
    // Only a page on the Hub itself (13 Dec 2026, round 5 audit): "/\\other.site" and the like are refused
    const dest = back && back.startsWith("/") && !/^\/[\/\\]/.test(back) && !/[\x00-\x1f]/.test(back) && !back.startsWith("/login") && sameSite(back, req.url) ? back : "/";
    return NextResponse.redirect(new URL(dest, req.url));
  }

  // Allow auth routes and public assets
  if (pathname.startsWith("/api/auth") || pathname === "/api/users/public" || pathname.startsWith("/_next") || pathname === "/login" || pathname === "/terms" || pathname === "/privacy" || pathname === "/get-app" /* phone apps: the store buttons, public */ || pathname === "/api/terms" || pathname.startsWith("/toolbox-talk") || pathname.startsWith("/report-incident/") || pathname.startsWith("/api/report-incident/") || pathname.startsWith("/crew-offer/") || pathname.startsWith("/api/crew-offer/") || pathname.startsWith("/storage-quote/") || pathname.startsWith("/api/storage-quote/") /* storage quote links: the token is the key */ || pathname.startsWith("/crew-booking/") || pathname.startsWith("/api/crew-booking/") || pathname.startsWith("/crew-availability/") || pathname.startsWith("/api/crew-availability/") || pathname === "/join-crew" || pathname.startsWith("/join-crew/") || pathname === "/join-freelancers" || pathname === "/join-tws" || pathname === "/api/crew-signup" || pathname === "/hs-policy" || pathname === "/api/hs-policy" /* the H&S policy: public, read from the sign-up form and booking links */ || pathname.startsWith("/crew-details/") || pathname.startsWith("/api/crew-details/") /* crew sign-up and details links: public, check their own tokens and limits */ || pathname.startsWith("/p/") || pathname.startsWith("/api/p/") /* meeting poll links */ || pathname.startsWith("/piece/") || pathname.startsWith("/api/piece-public/") /* scenery label pages: the piece's random token is the key */ || pathname.startsWith("/email/") || pathname.startsWith("/api/whats-new/shot/") /* What's new email images */ || pathname.startsWith("/coster/") || pathname.startsWith("/api/coster-signoff/") || pathname.startsWith("/designer-link/") || pathname.startsWith("/api/designer-link/") || pathname.startsWith("/api/sample-images/") || pathname.startsWith("/api/approval-photos/") /* check their own access: staff, a designer login or ?t= link */ || pathname.startsWith("/api/productions/") && pathname.endsWith("/toolbox-signatures") || pathname.startsWith("/api/productions/") && pathname.endsWith("/toolbox-info") || pathname === "/api/show-reports/ingest" || pathname === "/api/invoice-import" /* checks the cron secret or an admin itself */ || pathname === "/api/venues/onedrive/run" /* venue documents from OneDrive: checks the cron secret itself */ || pathname === "/api/marketing/enquiry" /* the website enquiry form: public, checks its own origin and limits */ || pathname.startsWith("/interview/") /* Recruitment: an applicant's interview booking link, the code is the key */ || pathname.startsWith("/cdm/") || pathname.startsWith("/api/cdm/") /* CDM appointment letters to sign: the code is the key */ || pathname.startsWith("/event-contract/") || pathname.startsWith("/api/event-contract/") /* event contracts and variations to sign (Events 2.5): the code is the key */ || pathname.startsWith("/event-proposal/") || pathname.startsWith("/api/event-proposal/") /* events proposals to a client (Events 2.8): the code is the key */ || pathname.startsWith("/rider/") || pathname.startsWith("/api/rider/") /* production riders: a venue's rider link, the token is the key */ || pathname.startsWith("/event-info/") || pathname.startsWith("/api/event-info/") /* an event's public info page (Events 3.7): the code is the key, published parts only */ || pathname.startsWith("/offer/") || pathname.startsWith("/starter/") || pathname.startsWith("/reference/") || pathname.startsWith("/stay/") /* Recruitment: offer to sign, new starter form, referee links; the code is the key */ || pathname.startsWith("/api/careers/") /* Recruitment: the websites' jobs feed and apply form, public, checks its own origin and limits */ || pathname.startsWith("/api/rentals-web/") /* Rentals website: the public kit feed, availability and photos (ticked kit only) */ || pathname.startsWith("/hire-quote/") || pathname.startsWith("/api/hire-quote/") || pathname.startsWith("/api/rentals-email/") || pathname.startsWith("/rentals-unsubscribe/") /* the Friday offers email: opens, clicks and unsubscribe (the token is the key) */ /* a client's final-price link: the token is the key */ || pathname === "/api/marketing/enquiries/import" /* checks the cron secret or an admin itself */ || pathname.startsWith("/api/marketing/newsletter/") /* newsletter sign-up, confirm and unsubscribe links: public */ || pathname === "/api/teams/messages" /* Teams: checks the Bot Framework's signed token itself */ || pathname === "/tv" /* the short address a TV types: shows a code to link it (18 Dec 2026) */ || pathname.startsWith("/tv/") || pathname.startsWith("/api/tv/") /* TV screens: the screen's secret token is the key, view only */ || pathname.startsWith("/api/calendar-feed/") /* calendar feeds for Outlook and phones: the secret in the link is the key, read only */ || pathname.startsWith("/app-report/") || pathname.startsWith("/api/app-report/") /* PSG apps' public "report a problem or idea" form: checks its own limits */ || pathname.startsWith("/status/") /* PSG apps' public status pages (only apps with it switched on), read only */ || pathname.startsWith("/.well-known/oauth-") || pathname === "/api/mcp" || pathname === "/api/mcp/oauth/register" || pathname === "/api/mcp/oauth/token" || pathname === "/api/mcp/oauth/revoke" /* Apps stage 12: the Claude connector; /api/mcp checks its own Bearer pass, the rest are OAuth sign-in steps */) {
    return NextResponse.next();
  }

  if (!isLoggedIn) {
    // The phone apps get a plain answer, never the website's sign-in page
    if (pathname.startsWith("/api/app/")) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    const loginUrl = new URL("/login", req.url);
    // The Claude connector's Allow page needs its whole link back after signing in (Apps stage 12)
    loginUrl.searchParams.set("callbackUrl", pathname === "/connect-claude" ? pathname + req.nextUrl.search : pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Crew app logins (stage 3a, 7 Dec 2026) open only the crew app, their notifications and the terms:
  // every other page goes to the crew app, every other API is refused. (Their offer, booking and
  // details links are public above and check their own tokens.)
  if ((req.auth?.user as { role?: string } | undefined)?.role === "crew" && !crewMayOpen(pathname)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Your account doesn't have access to this area" }, { status: 403 });
    return NextResponse.redirect(new URL("/crew-app", req.url));
  }

  // Two-step sign-in (13 Dec 2026, round 5 audit): staff who haven't set it up yet can only set it up
  if ((req.auth?.user as { twoStepSetup?: boolean } | undefined)?.twoStepSetup && !twoStepMayOpen(pathname)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Set up two-step sign-in first", twoStep: true }, { status: 403 });
    return NextResponse.redirect(new URL("/two-step", req.url));
  }

  // Only the door sets the Events mark (below); one sent by a browser is refused
  if (pathname.startsWith("/api/") && req.headers.has(EVENTS_DOOR)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (pathname.startsWith("/api/") && moduleDenied(pathname, req.method, (req.auth?.user ?? {}) as { role?: string; email?: string | null; permissions?: string | null })) {
    const u = (req.auth?.user ?? {}) as { role?: string; email?: string | null; permissions?: string | null };
    if (!(u.email && isReviewEmail(u.email)) && eventsDoor(pathname, u)) {
      const h = new Headers(req.headers);
      h.set(EVENTS_DOOR, "1");
      return NextResponse.next({ request: { headers: h } });
    }
    return NextResponse.json({ error: "Your account doesn't have access to this area" }, { status: 403 });
  }
  if (pathname.startsWith("/api/") && financeViewOnlyWrite(pathname, req.method, (req.auth?.user ?? {}) as { role?: string; permissions?: string | null })) {
    return NextResponse.json({ error: FINANCE_VIEW_ONLY_MESSAGE }, { status: 403 });
  }

  return NextResponse.next();
}

/** What staff can open before they've set up two-step sign-in. */
function twoStepMayOpen(pathname: string) {
  return pathname === "/two-step" || pathname === "/api/two-step" || pathname.startsWith("/api/auth") || pathname === "/terms" || pathname === "/privacy" || pathname === "/api/terms";
}

/** Does this path stay on the Hub? */
function sameSite(path: string, base: string) {
  try { return new URL(path, base).origin === new URL(base).origin; } catch { return false; }
}

/**
 * A change sent with the Hub's sign-in cookie must come from the Hub's own pages (13 Dec 2026, round 5
 * audit): another site can't make a signed-in browser change things. Browsers say where a request came
 * from (Origin); a request that says another site is refused.
 */
function foreignOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS" || !req.nextUrl.pathname.startsWith("/api/")) return false;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  let host: string;
  try { host = new URL(origin).host.toLowerCase(); } catch { return true; }
  const ours = [req.headers.get("x-forwarded-host"), req.headers.get("host"), req.nextUrl.host].filter((h): h is string => !!h).flatMap(h => h.split(",")).map(h => h.trim().toLowerCase());
  return !ours.includes(host);
}

const withCookie = auth(async req => {
  // Only when the sign-in cookie came with it: public forms on our websites send none and check their own origin
  if (req.auth && foreignOrigin(req)) return NextResponse.json({ error: "That came from another website" }, { status: 403 });
  const scoped = await scopeCheck(req as ProxyReq);
  return scoped ?? handle(req as ProxyReq);
});

/** Company limits across Finance (13 Dec 2026): refused before the route runs. */
async function scopeCheck(req: ProxyReq) {
  const u = req.auth?.user as { role?: string; permissions?: string | null } | undefined;
  if (!u || !req.nextUrl.pathname.startsWith("/api/")) return null;
  const why = await financeScopeDenied(req.nextUrl.pathname, u).catch(() => null);
  return why ? NextResponse.json({ error: why }, { status: 403 }) : null;
}

/**
 * PSG Hub / TWS Hub phone apps (9 Dec 2026): a request carrying the phone's own token is checked here
 * and then goes through exactly the same rules as the website. A wrong or ended token is refused (never
 * sent to the sign-in page). Sign-in itself (/api/app/v1/auth/…) is open.
 */
export async function proxy(req: NextRequest, ctx: unknown) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/app/v1/auth/")) return NextResponse.next();
  const token = appTokenFrom(req.headers.get("authorization"));
  if (token) {
    const s = await sessionForAppToken(token);
    if (!s) return NextResponse.json({ error: "Signed out. Sign in again." }, { status: 401 });
    const r = Object.assign(req, { auth: s.session }) as ProxyReq;
    return (await scopeCheck(r)) ?? handle(r);
  }
  return (withCookie as unknown as (r: NextRequest, c: unknown) => Promise<Response>)(req, ctx);
}

export default proxy;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|psg-logo.png|robots.txt).*)"],
};
