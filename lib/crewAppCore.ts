// Crew app (Replacing TeamTrack, stage 3a, 7 Dec 2026): rules shared by the proxy, the server and the
// tests (no server imports). A crew login is a Hub login of its own type ("crew") for someone in the
// crew directory: it opens the crew app and nothing else in the Hub.

/** What a crew app login may open: the crew app, notifications, the terms, and static files. */
export function crewMayOpen(pathname: string) {
  if (pathname === "/crew-app" || pathname.startsWith("/crew-app/") || pathname.startsWith("/api/crew-app/")) return true;
  // TWS stage part c: one login. Crew linked to a TWS staff profile open their workshop My work (the
  // space still checks it's theirs).
  if (/^\/(?:api\/)?spaces\/[a-z0-9-]{2,30}\/my-work(?:\/|$)/.test(pathname)) return true;
  if (pathname === "/api/notifications" || pathname.startsWith("/api/notifications/")) return true;
  // The PSG Hub / TWS Hub phone apps' own routes (9 Dec 2026): they check who's asking themselves
  if (pathname.startsWith("/api/app/v1/")) return true;
  if (pathname === "/api/terms/accept") return true;
  // Files in public/ only: top level or its asset folders (no page route can match these)
  return /^\/(?:(?:fonts|avatars|production-logos|email|release-notes|teams)\/)?[\w-]+(?:\.[\w-]+)*\.(png|jpg|jpeg|svg|ico|webp|json|webmanifest|txt|woff2?)$/i.test(pathname);
}

/**
 * Crewing in the Rentals & Crew space (7 Dec 2026): a crewing page's link as its address inside the
 * space, so clicking about never drops out of it. base = "/spaces/<slug>"; with no base the link is
 * left as it is (the main Hub). Links to anything but crewing pages stay as they are.
 */
export function spaceCrewHref(base: string | null | undefined, href: string) {
  if (!base) return href;
  const m = href.match(/^([^?#]*)(.*)$/)!;
  const path = m[1], rest = m[2];
  if (path === "/crew-expenses") return `${base}/crew/expenses${rest}`;
  if (path === "/crew/home") return `${base}/crew${rest}`;
  if (path === "/crew/rates") return `${base}/crew/pay-rates${rest}`;
  if (path === "/crew/bookings" || path.startsWith("/crew/bookings/")) return `${base}${path}${rest}`;
  if (path === "/crew") return `${base}/crew/people${rest}`;
  const person = path.match(/^\/crew\/(\d+)$/);
  if (person) return `${base}/crew/people/${person[1]}${rest}`;
  return href;
}
