// An Apps space's own menu (13 Dec 2026): the pages under /spaces/<slug>/ for PSG's software. New account
// only for those who can act in the apps. Browser-safe (used by SpaceShell and the tests).
export function appsSpaceNav(base: string, canManage: boolean): { href: string; label: string }[] {
  return [
    { href: base, label: "Home" },
    { href: `${base}/apps/inbox`, label: "Inbox" },
    { href: `${base}/apps/customers`, label: "Customers" },
    { href: `${base}/apps/payments`, label: "Failed payments" },
    { href: `${base}/apps/health`, label: "Health" },
    { href: `${base}/apps/revenue`, label: "Revenue" },
    ...(canManage ? [{ href: `${base}/apps/new-account`, label: "New account" }] : []),
    { href: `${base}/apps/emails`, label: "Summary emails" },
  ];
}

/** Apps development (15 Dec 2026): the menu's DEVELOPMENT part (All apps and the four groups) and PINNED apps. */
export function appsDevNav(base: string, pinned: { key: string; name: string }[] = []): { dev: { href: string; label: string }[]; pinned: { href: string; label: string }[] } {
  return {
    dev: [
      { href: `${base}/apps/all`, label: "All apps" },
      { href: `${base}/apps/schedule`, label: "Dev schedule" },
      { href: `${base}/apps/reports`, label: "Bugs and feedback" },
      { href: `${base}/apps/upkeep`, label: "Health and renewals" },
      { href: `${base}/apps/ideas`, label: "Ideas" },
      { href: `${base}/apps/connector`, label: "Claude connector" },
      { href: `${base}/apps/group/shows`, label: "Shows and audiences" },
      { href: `${base}/apps/group/events`, label: "Events and on site" },
      { href: `${base}/apps/group/kit`, label: "Kit and touring" },
      { href: `${base}/apps/group/psg`, label: "PSG products" },
    ],
    pinned: pinned.map(p => ({ href: `${base}/apps/app/${p.key}`, label: p.name })),
  };
}

/** May someone open a space of this kind? An Apps space only if they can see the Apps section (on top of the
 *  usual space rules); every other kind is unchanged. */
export const spaceKindAllowed = (kind: string | null | undefined, canApps: boolean) => kind !== "apps" || canApps;

/** The spaces someone sees, Apps spaces only if allowed and last in the list (the sidebar's Spaces). */
export function visibleSpaces<T extends { kind?: string | null }>(spaces: T[], canApps: boolean): T[] {
  const ok = spaces.filter(s => spaceKindAllowed(s.kind, canApps));
  return [...ok.filter(s => s.kind !== "apps"), ...ok.filter(s => s.kind === "apps")];
}
