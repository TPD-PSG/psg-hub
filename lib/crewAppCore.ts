// Crew app (Replacing TeamTrack, stage 3a, 7 Dec 2026): rules shared by the proxy, the server and the
// tests (no server imports). A crew login is a Hub login of its own type ("crew") for someone in the
// crew directory: it opens the crew app and nothing else in the Hub.

/** What a crew app login may open: the crew app, notifications, the terms, and static files. */
export function crewMayOpen(pathname: string) {
  if (pathname === "/crew-app" || pathname.startsWith("/crew-app/") || pathname.startsWith("/api/crew-app/")) return true;
  if (pathname === "/api/notifications" || pathname.startsWith("/api/notifications/")) return true;
  if (pathname === "/api/terms/accept") return true;
  // Files in public/ only: top level or its asset folders (no page route can match these)
  return /^\/(?:(?:fonts|avatars|production-logos|email|release-notes|teams)\/)?[\w-]+(?:\.[\w-]+)*\.(png|jpg|jpeg|svg|ico|webp|json|webmanifest|txt|woff2?)$/i.test(pathname);
}
