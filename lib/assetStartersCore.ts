// Assets stage 4 (15 Dec 2026): kit lists for each role, the plain rules. A role's list is matched to a
// new starter's job title by its words ("Production Manager" fits "Senior Production Manager").
export type RoleKit = { role: string; items: string[] };
export const MAX_ROLES = 60, MAX_ITEMS = 30;

export class StarterInputError extends Error {}

export function parseRoleKits(raw: unknown): RoleKit[] {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  const out: RoleKit[] = [];
  for (const r of v.slice(0, MAX_ROLES)) {
    const role = typeof r?.role === "string" ? r.role.trim().slice(0, 80) : "";
    const items = Array.isArray(r?.items) ? r.items.filter((x: unknown): x is string => typeof x === "string").map((x: string) => x.trim().slice(0, 80)).filter(Boolean).slice(0, MAX_ITEMS) : [];
    if (role && !out.some(o => o.role.toLowerCase() === role.toLowerCase())) out.push({ role, items });
  }
  return out;
}

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The kit list for a job title: the role whose words all appear in the title (the longest such match). */
export function kitFor(jobTitle: string, kits: RoleKit[]): RoleKit | null {
  const t = new Set(words(jobTitle));
  let best: RoleKit | null = null;
  for (const k of kits) {
    const w = words(k.role);
    if (w.length && w.every(x => t.has(x)) && (!best || w.length > words(best.role).length)) best = k;
  }
  return best;
}

/** What a leaver still has, as words for the refusal. */
export function kitOutText(kit: { asset: { number: string; name: string } }[]) {
  if (!kit.length) return null;
  const list = kit.slice(0, 6).map(k => `${k.asset.number} ${k.asset.name}`).join(", ") + (kit.length > 6 ? ` and ${kit.length - 6} more` : "");
  return `They still have company kit: ${list}. Mark it back in Assets first.`;
}
