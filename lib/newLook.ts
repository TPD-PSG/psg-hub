// The "New look (beta)" switch (new-look build brief, stage 1, 28 Nov 2026): a per-person setting,
// off by default, kept in the user's preferences. Both looks run on the same data and routes; the
// switch only changes the shell and the pages the brief lists. Admins can turn it on for anyone.
import { prisma } from "./prisma";
import { safeJson } from "./parse";

export const NEW_LOOK_KEY = "newLook";

export async function newLookFor(userId: number | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  return safeJson<Record<string, unknown>>(u?.preferences ?? null, {})[NEW_LOOK_KEY] === true;
}

/** Turn it on or off, keeping every other preference as it is. */
/** Change a person's preferences safely: read, change, and write only if nobody else wrote in between
 *  (else try again). Two saves at once used to overwrite each other, so a hidden "Needs you" line came
 *  back (3 Dec 2026). */
export async function updatePrefs(userId: number, change: (prefs: Record<string, unknown>) => void): Promise<Record<string, unknown> | null> {
  for (let tries = 0; tries < 8; tries++) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
    if (!u) return null;
    const prefs = safeJson<Record<string, unknown>>(u.preferences, {});
    change(prefs);
    const next = JSON.stringify(prefs);
    if (next === (u.preferences ?? "{}")) return prefs;
    const done = await prisma.user.updateMany({ where: { id: userId, preferences: u.preferences }, data: { preferences: next } });
    if (done.count) return prefs;
  }
  throw new Error("Couldn't save your preferences: try again");
}

export async function setNewLook(userId: number, on: boolean) {
  return !!(await updatePrefs(userId, prefs => { if (on) prefs[NEW_LOOK_KEY] = true; else delete prefs[NEW_LOOK_KEY]; }));
}

// ── Home (stage 4) ───────────────────────────────────────────────────────────

export const HOME_ROLES = ["director", "pm", "office"] as const;
export type HomeRole = (typeof HOME_ROLES)[number];
/** The person's Home role: what an admin set, else director for admins and PM for everyone else. */
export const homeRoleOf = (u: { role: string; homeRole?: string | null }): HomeRole =>
  (HOME_ROLES as readonly string[]).includes(u.homeRole ?? "") ? (u.homeRole as HomeRole) : u.role === "admin" ? "director" : "pm";

/** Pinned shortcuts on Home: six menu pages, chosen per person (default by role). */
export const PIN_DEFAULTS: Record<HomeRole, string[]> = {
  director: ["/productions", "/bd", "/finance", "/director", "/calendar", "/jobs"],
  pm: ["/productions?mine=1", "/tasks", "/calendar", "/schedule", "/hotels", "/haulage"],
  office: ["/finance?tab=expenses", "/finance", "/property", "/health-safety", "/suppliers", "/tasks"],
};
export async function pinsFor(userId: number): Promise<string[] | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  const p = safeJson<Record<string, unknown>>(u?.preferences ?? null, {}).pinned;
  return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string").slice(0, 6) : null;
}
export async function setPins(userId: number, hrefs: string[] | null) {
  await updatePrefs(userId, prefs => { if (hrefs) prefs.pinned = hrefs.slice(0, 6); else delete prefs.pinned; });
}

// ── Needs you: things a person has hidden from their Home (28 Nov 2026) ─────────────────────
// Kept in their preferences as { key: version }. A hidden item comes back by itself if it changes
// (a new due date, an updated budget line), since its version no longer matches. A deleted one
// (3 Dec 2026) is kept as "deleted" and stays off Home even when it changes, until brought back.
export const NEEDS_DELETED = "deleted";
export const NEEDS_HIDDEN_KEY = "needsHidden";
export const NEED_KEY = /^[a-z]+:[\w:.\-]{1,120}$/;

export async function hiddenNeedsFor(userId: number): Promise<Record<string, string>> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  const h = safeJson<Record<string, unknown>>(u?.preferences ?? null, {})[NEEDS_HIDDEN_KEY];
  return h && typeof h === "object" && !Array.isArray(h) ? Object.fromEntries(Object.entries(h).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
}
/**
 * Change what's hidden: `change` maps key → version to hide (or "deleted"), or null to show again.
 * `change: null` shows every hidden one again (deleted ones too if `alsoDeleted`). `keepOnly` forgets
 * hidden ones that have gone; deleted ones are kept, so they stay deleted if they come back.
 */
export async function setHiddenNeeds(userId: number, change: Record<string, string | null> | null, keepOnly?: Set<string>, alsoDeleted = false) {
  let out: Record<string, string> = {};
  await updatePrefs(userId, prefs => {
    const h = prefs[NEEDS_HIDDEN_KEY];
    const had = h && typeof h === "object" && !Array.isArray(h) ? Object.fromEntries(Object.entries(h).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
    let hidden: Record<string, string> = change === null ? (alsoDeleted ? {} : Object.fromEntries(Object.entries(had).filter(([, v]) => v === NEEDS_DELETED))) : { ...had };
    for (const [k, v] of Object.entries(change ?? {})) { if (v === null) delete hidden[k]; else hidden[k] = v; }
    if (keepOnly) hidden = Object.fromEntries(Object.entries(hidden).filter(([k, v]) => v === NEEDS_DELETED || keepOnly.has(k)));
    // Never let the list grow without end: keep the newest 200
    const entries = Object.entries(hidden).slice(-200);
    if (entries.length) prefs[NEEDS_HIDDEN_KEY] = Object.fromEntries(entries); else delete prefs[NEEDS_HIDDEN_KEY];
    out = Object.fromEntries(entries);
  });
  return out;
}
