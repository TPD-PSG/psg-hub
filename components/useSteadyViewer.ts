// The signed-in person's role and permissions for the menus (13 Dec 2026). If the session check fails for a
// moment (a deploy restarting the live site, a dropped connection), useSession() gives no user and the menus
// used to drop to an ordinary member's, hiding Admin and Finance. This keeps the last role seen in this tab
// until the session answers again. Only what the menu shows: every page and API still checks on the server.
"use client";
import { useEffect } from "react";
import { useSession } from "next-auth/react";

type Viewer = { role: string; permissions: string | null };
const kept: { v: Viewer | null } = { v: null }; // this tab only; a fresh page load starts empty, as the server render does

export function useSteadyViewer(): Viewer {
  const { data, status } = useSession();
  const u = data?.user as { role?: string; permissions?: string | null } | undefined;
  const ok = status === "authenticated" && !!u?.role;
  const role = u?.role, permissions = u?.permissions ?? null;
  useEffect(() => { if (ok && role) kept.v = { role, permissions }; }, [ok, role, permissions]);
  if (ok && role) return { role, permissions };
  return kept.v ?? { role: role ?? "member", permissions };
}
