"use client";

// The Hub's own top bar and sidebar, except inside a company space (/spaces/…), which draws its
// own chrome in its brand (app/spaces/[slug]/layout.tsx).
import { usePathname } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import NewShell, { type ShellSpace } from "@/components/NewShell";

export default function AppChrome({ header, children, newLook = false, spaces = [] }: { header: React.ReactNode; children: React.ReactNode; newLook?: boolean; spaces?: ShellSpace[] }) {
  const pathname = usePathname() ?? "";
  // Company spaces and the client builds page draw their own chrome in the builder's brand; the
  // no-login incident form (QR on site) crew offer links and meeting poll links are pages of their own
  if (pathname.startsWith("/spaces/") || pathname === "/my-builds" || pathname === "/my-events" /* an event client's view (Events 4.2) */ || pathname === "/get-app" /* phone apps: store buttons */ || pathname === "/my-hires" || pathname === "/my-storage" || pathname.startsWith("/storage-quote/") || pathname.startsWith("/hire-quote/") /* a client's hire price link */ || pathname.startsWith("/rentals-unsubscribe/") || pathname === "/storage/labels" /* storage item labels: a print sheet */ || pathname === "/health-safety/check-labels" /* H&S check QR labels: a print sheet */ || pathname.startsWith("/report-incident/") || pathname.startsWith("/crew-offer/") || pathname.startsWith("/crew-booking/") || pathname.startsWith("/crew-availability/") || pathname === "/crew-app" || pathname.startsWith("/crew-app/") || pathname === "/join-crew" || pathname.startsWith("/join-crew/") || pathname === "/join-freelancers" || pathname === "/join-tws" || pathname.startsWith("/crew-details/") || pathname.startsWith("/p/") || pathname.startsWith("/interview/") || pathname.startsWith("/cdm/") /* CDM appointment letters to sign */ || pathname.startsWith("/event-contract/") /* event contracts to sign (Events 2.5) */ || pathname.startsWith("/event-proposal/") /* events proposals to a client (Events 2.8) */ || pathname.startsWith("/event-info/") /* an event's public info page (Events 3.7) */ || pathname.startsWith("/offer/") || pathname.startsWith("/starter/") || pathname.startsWith("/reference/") || pathname.startsWith("/stay/") /* recruitment links */ /* an applicant's interview booking link */ || pathname.startsWith("/piece/") /* scenery label pages: no Hub menus */ || pathname === "/tv" || pathname.startsWith("/tv/") /* TV screens and the code page that links one: full screen */ || pathname.startsWith("/coster/") || pathname.startsWith("/designer-link/") || pathname === "/designer" || pathname === "/terms" || pathname === "/two-step" /* two-step sign-in set-up */ || pathname.startsWith("/status/") || pathname.startsWith("/app-report/") /* PSG apps' public status pages and report form: the app's own look */) return <>{children}</>;
  // New look (beta): its own sidebar shell (same routes and pages)
  if (newLook && pathname !== "/login") return <NewShell spaces={spaces}>{children}</NewShell>;
  return (
    <>
      {header}
      <div className="flex" style={{ minHeight: "calc(100vh - 56px)" }}>
        <Sidebar />
        <main className="flex-1 min-w-0 px-4 md:px-6 py-6 md:py-8">{children}</main>
      </div>
    </>
  );
}
