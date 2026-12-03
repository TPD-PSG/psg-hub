// entityIds: the companies this person may see (missing = all; see lib/companyScope). Admins ignore it.
// spaceEntityIds was its first version (spaces only) and is still read.
// editProductions (3 Dec 2026): a PSG staff login ticked in Admin → Users can edit and archive the
// productions they can open (the Edit and Archive buttons). Deleting a production stays admin-only.
export type UserPerms = { modules: string[]; allProductions: boolean; hiddenSections?: string[]; entityIds?: number[]; spaceEntityIds?: number[]; editProductions?: boolean };

/** Can this login edit a production's settings (name, dates, venue…) and archive it? */
export const canEditProductions = (role: string | null | undefined, rawPerms: string | null | undefined) =>
  role === "admin" || (role === "member" && parsePerms(rawPerms).editProductions === true);

// Modules a client can access regardless of stored permissions
const CLIENT_MODULES = new Set(["productions", "venues"]);
// Modules a freelancer can access regardless of stored permissions
const FREELANCER_MODULES = new Set(["productions", "venues", "tasks", "suppliers", "fun", "ask"]);

export function parsePerms(raw: string | null | undefined): UserPerms {
  if (!raw) return { modules: ["bd", "productions", "venues", "tasks", "property", "finance", "sales", "marketing", "roadmap", "suppliers", "fun", "ask"], allProductions: true };
  try { return JSON.parse(raw); } catch { return { modules: [], allProductions: false }; }
}

// Production sections hidden by default for restricted roles (can be overridden per-user via permissions)
export const DEFAULT_HIDDEN_SECTIONS: Record<string, string[]> = {
  client: ["budget", "crew", "advancing", "links"],
  freelancer: ["budget", "crew", "advancing", "links"],
};

export function hiddenSectionsFor(role: string, rawPerms: string | null | undefined): Set<string> {
  if (role === "admin") return new Set();
  return new Set(parsePerms(rawPerms).hiddenSections ?? DEFAULT_HIDDEN_SECTIONS[role] ?? []);
}

export function canAccess(perms: UserPerms | null, module: string, role: string): boolean {
  if (role === "admin") return true;
  if (role === "client") return CLIENT_MODULES.has(module);
  if (role === "freelancer") return FREELANCER_MODULES.has(module);
  if (!perms) return false;
  return perms.modules.includes(module);
}
