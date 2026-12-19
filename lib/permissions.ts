// entityIds: the companies this person may see (missing = all; see lib/companyScope). Admins ignore it.
// spaceEntityIds was its first version (spaces only) and is still read.
// editProductions (3 Dec 2026): a PSG staff login ticked in Admin → Users can edit and archive the
// productions they can open (the Edit and Archive buttons). Deleting a production stays admin-only.
// financeViewOnly (6 Dec 2026): with the Finance section, sees all of Finance and can download, but changes nothing.
// projections / seeSalaries (12 Dec 2026): Finance › Projections is for admins and Finance staff with the
// Projections tick; pay in its staff plan only for admins and those with See salaries too.
// appsManage (13 Dec 2026): with the Apps section, can act in PSG's apps (create accounts, reply, approve, account
// actions). appsSupportSignIn: can sign in to a customer's account to help, when the customer allows it.
export type UserPerms = { modules: string[]; allProductions: boolean; hiddenSections?: string[]; entityIds?: number[]; spaceEntityIds?: number[]; editProductions?: boolean; financeViewOnly?: boolean; projections?: boolean; seeSalaries?: boolean; appsManage?: boolean; appsSupportSignIn?: boolean; storageDelete?: boolean; materials?: boolean; eventsRole?: string };

/** How much of Finance › Projections this login has: "edit", "view" (Finance view only) or null. */
export function projectionsLevel(role: string | null | undefined, rawPerms: string | null | undefined): "edit" | "view" | null {
  if (role === "admin") return "edit";
  if (role !== "member") return null;
  const p = parsePerms(rawPerms);
  if (!p.modules.includes("finance") || p.projections !== true) return null;
  return p.financeViewOnly ? "view" : "edit";
}
/** Can this login see pay in a projection's staff plan? */
export const canSeeSalaries = (role: string | null | undefined, rawPerms: string | null | undefined) =>
  role === "admin" || (projectionsLevel(role, rawPerms) !== null && parsePerms(rawPerms).seeSalaries === true);

/** Can this login edit a production's settings (name, dates, venue…) and archive it? */
export const canEditProductions = (role: string | null | undefined, rawPerms: string | null | undefined) =>
  role === "admin" || (role === "member" && parsePerms(rawPerms).editProductions === true);

/** How much of Finance this login has: "full", "view" (look and download only) or null (none). */
export function financeLevel(role: string | null | undefined, rawPerms: string | null | undefined): "full" | "view" | null {
  if (role === "admin") return "full";
  if (role !== "member") return null;
  const p = parsePerms(rawPerms);
  if (!p.modules.includes("finance")) return null;
  return p.financeViewOnly ? "view" : "full";
}
export const FINANCE_VIEW_ONLY_MESSAGE = "You have view-only access to Finance: you can look and download, but not change anything";

/** The Apps space (13 Dec 2026): PSG's own software (x-over, Stage Door, Stagecycle, Nightrun) at a glance.
 *  Admins always; PSG staff only with the Apps tick in Admin → Users (never on by default); nobody else. */
export function canSeeApps(role: string | null | undefined, rawPerms: string | null | undefined): boolean {
  if (role === "admin") return true;
  if (role !== "member" || !rawPerms) return false;
  const modules = parsePerms(rawPerms)?.modules;
  return Array.isArray(modules) && modules.includes("apps");
}

/** Acting in PSG's apps from the Apps space (13 Dec 2026): creating accounts, replying, approving, account actions.
 *  Admins always; PSG staff only with the Apps tick AND "Can act in the apps"; nobody else. */
export function canManageApps(role: string | null | undefined, rawPerms: string | null | undefined): boolean {
  if (role === "admin") return true;
  if (!canSeeApps(role, rawPerms)) return false;
  return parsePerms(rawPerms)?.appsManage === true;
}

/** Signing in to a customer's account to help (only when the customer allows it in the app).
 *  Admins always; PSG staff only with the Apps tick AND "Can sign in to customer accounts"; nobody else. */
export function canSupportSignIn(role: string | null | undefined, rawPerms: string | null | undefined): boolean {
  if (role === "admin") return true;
  if (!canSeeApps(role, rawPerms)) return false;
  return parsePerms(rawPerms)?.appsSupportSignIn === true;
}

// Modules a client can access regardless of stored permissions
const CLIENT_MODULES = new Set(["productions", "venues"]);
// Modules a freelancer can access regardless of stored permissions
const FREELANCER_MODULES = new Set(["productions", "venues", "tasks", "suppliers", "fun", "ask"]);

/** A crew app login's stored permissions: nothing (the crew app checks the person itself). */
export const CREW_PERMS = JSON.stringify({ modules: [], allProductions: false, entityIds: [] });

export function parsePerms(raw: string | null | undefined): UserPerms {
  // Nothing saved (13 Dec 2026, round 5 audit): the everyday sections, but never Finance, which an admin
  // has to tick in Admin › Users (it opens bank details and payments)
  if (!raw) return { modules: ["bd", "productions", "crew", "venues", "tasks", "property", "sales", "marketing", "roadmap", "suppliers", "storage", "fun", "ask", "recruitment"], allProductions: true };
  try { return JSON.parse(raw); } catch { return { modules: [], allProductions: false }; }
}

// Production sections hidden by default for restricted roles (can be overridden per-user via permissions)
export const DEFAULT_HIDDEN_SECTIONS: Record<string, string[]> = {
  client: ["budget", "crew", "advancing", "links", "closedown"],
  freelancer: ["budget", "crew", "advancing", "links", "closedown"],
};

export function hiddenSectionsFor(role: string, rawPerms: string | null | undefined): Set<string> {
  if (role === "admin") return new Set();
  return new Set(parsePerms(rawPerms).hiddenSections ?? DEFAULT_HIDDEN_SECTIONS[role] ?? []);
}

export function canAccess(perms: UserPerms | null, module: string, role: string): boolean {
  if (role === "admin") return true;
  if (role === "client") return CLIENT_MODULES.has(module);
  if (role === "freelancer") return FREELANCER_MODULES.has(module);
  if (role === "crew") return false; // crew app logins (stage 3a): only the crew app, never a Hub module
  if (!perms) return false;
  return perms.modules.includes(module);
}

/** Recruitment (15 Dec 2026, Toby: a way to turn it off for someone): admins, and staff with the
 *  Recruitment tick in Admin › Users. Every staff login had it, so the tick was added for them all. */
export function canUseRecruitment(role: string | null | undefined, rawPerms: string | null | undefined): boolean {
  if (role === "admin") return true;
  return role === "member" && parsePerms(rawPerms).modules.includes("recruitment");
}

/** Deleting storage items (15 Dec 2026, Toby): admins, and PSG staff with Storage and the
 *  "Can delete storage items" tick in Admin › Users. */
export function canDeleteStorageItems(role: string | null | undefined, rawPerms: string | null | undefined): boolean {
  if (role === "admin") return true;
  if (role !== "member") return false;
  const p = parsePerms(rawPerms);
  return p.modules.includes("storage") && p.storageDelete === true;
}

/** A company space's Materials & kit page (15 Dec 2026, Toby): PSG staff, and freelancers with the
 *  "Can use Materials & kit" tick in Admin › Users (stock, booking out, stock takes, labels; not POs). */
export function canUseSpaceMaterials(role: string | null | undefined, rawPerms: string | null | undefined): boolean {
  if (role === "admin" || role === "member") return true;
  return role === "freelancer" && parsePerms(rawPerms).materials === true;
}

/** Who can add, edit and import suppliers (10 Dec 2026): admins, and PSG staff with the Suppliers tick.
 *  Freelancers can see the register but not change it; deleting stays admin-only. */
export function canEditSuppliers(role: string | null | undefined, rawPerms: string | null | undefined): boolean {
  if (role === "admin") return true;
  return role === "member" && canAccess(parsePerms(rawPerms), "suppliers", role);
}
