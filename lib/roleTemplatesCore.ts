// Role templates (14 Dec 2026): a saved set of what someone can see, to start a new login from
// (freelancers, clients, staff) instead of ticking every box. Applying one fills in the form;
// nothing changes for people already set up. Kept in the Setting table. Pure, so the test runs it.
export const ROLE_TEMPLATES_KEY = "users.roleTemplates";
export const TEMPLATE_ROLES = ["member", "client", "freelancer"] as const;
export type TemplatePerms = { modules: string[]; allProductions: boolean; hiddenSections?: string[]; editProductions?: boolean; financeViewOnly?: boolean };
export type RoleTemplate = { id: string; name: string; role: (typeof TEMPLATE_ROLES)[number]; note?: string; perms: TemplatePerms; builtIn?: boolean };

/** The starters, always there; a saved one with the same id replaces it. */
export const STARTER_TEMPLATES: RoleTemplate[] = [
  { id: "freelancer-crew", name: "Freelancer: crew on a show", role: "freelancer", builtIn: true, note: "Their shows only, no budgets, crew lists or advancing", perms: { modules: ["productions", "tasks"], allProductions: false, hiddenSections: ["budget", "crew", "advancing", "links", "closedown"] } },
  { id: "client-producer", name: "Client: producer or GM", role: "client", builtIn: true, note: "Their shows only, no budgets or crew", perms: { modules: ["productions"], allProductions: false, hiddenSections: ["budget", "crew", "advancing", "links", "closedown"] } },
  { id: "staff-pm", name: "Staff: production manager", role: "member", builtIn: true, note: "Every show, crew, venues, suppliers and tasks", perms: { modules: ["bd", "productions", "crew", "venues", "tasks", "suppliers", "ask", "recruitment"], allProductions: true, editProductions: true } },
  { id: "staff-office", name: "Staff: office and finance", role: "member", builtIn: true, note: "Finance, sales and suppliers; every show to look at", perms: { modules: ["productions", "tasks", "finance", "sales", "suppliers", "ask", "recruitment"], allProductions: true, editProductions: false } },
];

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const strs = (v: unknown, allowed?: readonly string[]) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && (!allowed || allowed.includes(x))))] : []);

/** A template from a form; throws a plain-English message when it isn't right. */
export function readTemplate(b: Record<string, unknown>, modules: readonly string[]): RoleTemplate {
  const name = str(b.name, 60);
  if (!name) throw new Error("Give the template a name");
  const role = str(b.role, 20) as RoleTemplate["role"];
  if (!(TEMPLATE_ROLES as readonly string[]).includes(role)) throw new Error("Pick member, client or freelancer (admins see everything)");
  const p = (b.perms && typeof b.perms === "object" ? b.perms : {}) as Record<string, unknown>;
  const perms: TemplatePerms = { modules: strs(p.modules, modules), allProductions: p.allProductions === true };
  if (Array.isArray(p.hiddenSections)) perms.hiddenSections = strs(p.hiddenSections).slice(0, 60);
  if (p.editProductions === true) perms.editProductions = true;
  if (p.financeViewOnly === true) perms.financeViewOnly = true;
  const id = str(b.id, 60).replace(/[^a-z0-9-]/gi, "").toLowerCase() || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "template";
  const note = str(b.note, 140);
  return { id, name, role, perms, ...(note ? { note } : {}) };
}

/** Saved templates over the starters (a saved one replaces the starter with its id; a removed starter stays away). */
export function mergeTemplates(saved: RoleTemplate[], removed: string[]): RoleTemplate[] {
  const out = STARTER_TEMPLATES.filter(t => !removed.includes(t.id) && !saved.some(s => s.id === t.id));
  return [...out, ...saved.map(s => ({ ...s, builtIn: false }))].sort((a, b) => TEMPLATE_ROLES.indexOf(a.role) - TEMPLATE_ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
}

/** The form's permissions after applying a template: its own ticks, keeping company and space choices. */
export function applyTemplate<P extends { modules: string[]; allProductions: boolean }>(current: P, t: RoleTemplate): P {
  const { hiddenSections, editProductions, financeViewOnly, ...rest } = current as P & TemplatePerms;
  void hiddenSections; void editProductions; void financeViewOnly;
  return { ...(rest as unknown as P), ...t.perms, modules: [...t.perms.modules] };
}
