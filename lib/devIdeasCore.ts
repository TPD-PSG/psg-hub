// Apps development stage 10 (16 Dec 2026): the ideas inbox and links between apps, the plain rules (no database).
// An idea is a new app (no app) or a feature of an app. Scored on fit, effort and revenue (1–5 each); the score
// is fit + revenue + (6 − effort), out of 15, so easy, well-fitting, money-making ideas come top.

export const IDEA_DECISIONS = [
  { key: "new", label: "To score" },
  { key: "go", label: "Go" },
  { key: "parked", label: "Parked" },
  { key: "no", label: "Not pursuing" },
] as const;
export type IdeaDecision = (typeof IDEA_DECISIONS)[number]["key"];
export const decisionLabel = (k: string) => IDEA_DECISIONS.find(d => d.key === k)?.label ?? "To score";

export const SCORE_WORDS = {
  fit: ["", "Doesn't fit", "A stretch", "Fits", "Fits well", "Exactly what we do"],
  effort: ["", "A few days", "A week or two", "About a month", "A few months", "Huge"],
  revenue: ["", "None", "A little", "Some", "Good", "Big"],
} as const;

/** Out of 15: fit + revenue + (6 − effort). Null until all three are scored. */
export function ideaScore(i: { fit: number | null; effort: number | null; revenue: number | null }): number | null {
  if (i.fit == null || i.effort == null || i.revenue == null) return null;
  return i.fit + i.revenue + (6 - i.effort);
}

export type IdeaView = {
  id: number; appKey: string | null; appName: string | null; title: string; detail: string | null; fromName: string | null; mine?: boolean;
  fit: number | null; effort: number | null; revenue: number | null; score: number | null;
  decision: IdeaDecision; decisionNote: string | null; decidedBy: string | null; decidedAt: string | null; aiNote?: string | null;
  roadmapItemId: number | null; newAppKey: string | null; newAppName: string | null; createdAt: string;
};

/** To score first (newest first), then by score, best first. */
export function sortIdeas(list: IdeaView[]): IdeaView[] {
  const rank = (d: IdeaDecision) => (d === "new" ? 0 : d === "go" ? 1 : d === "parked" ? 2 : 3);
  return [...list].sort((a, b) => rank(a.decision) - rank(b.decision) || (b.score ?? -1) - (a.score ?? -1) || (a.createdAt < b.createdAt ? 1 : -1));
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\r\n?/g, "\n").slice(0, max) : null);
const score = (v: unknown): number | null | undefined => {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined;
};

export type IdeaPatch = Partial<{ title: string; detail: string | null; appKey: string | null; fit: number | null; effort: number | null; revenue: number | null; decisionNote: string | null }>;
export function parseIdea(b: Record<string, unknown>, creating: boolean): { patch: IdeaPatch } | { error: string } {
  const patch: IdeaPatch = {};
  if ("title" in b || creating) { const t = text(b.title, 160); if (!t) return { error: "Give the idea a short name" }; patch.title = t; }
  if ("detail" in b) patch.detail = text(b.detail, 4000);
  if ("appKey" in b) patch.appKey = typeof b.appKey === "string" && /^[a-z0-9-]{2,40}$/.test(b.appKey) ? b.appKey : null;
  for (const k of ["fit", "effort", "revenue"] as const) if (k in b) {
    const n = score(b[k]);
    if (n === undefined) return { error: "Scores go from 1 to 5" };
    patch[k] = n;
  }
  if ("decisionNote" in b) patch.decisionNote = text(b.decisionNote, 1000);
  return { patch };
}

/** A key for a new app from its name: "Box Office Pro" → "box-office-pro". */
export function keyFromName(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "") || "new-app";
}

// ── Links between apps ───────────────────────────────────────────────────────────────────────────────────
export type AppLinkView = { id: number; from: string; to: string; note: string | null };
export type LinkSide = { id: number; other: string; note: string | null; dir: "out" | "in" };

/** The links touching one app, from that app's side ("out" = it feeds the other one). */
export function sidesFor(key: string, links: AppLinkView[]): LinkSide[] {
  return links.flatMap((l): LinkSide[] => (l.from === key ? [{ id: l.id, other: l.to, note: l.note, dir: "out" }] : l.to === key ? [{ id: l.id, other: l.from, note: l.note, dir: "in" }] : []));
}

/** Which apps a piece of work affects: the ones ticked on it, from a JSON list, never its own app. */
export function readAffects(raw: string | null | undefined, own?: string): string[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === "string" && /^[a-z0-9-]{2,40}$/.test(k) && k !== own))].slice(0, 20) : [];
  } catch { return []; }
}

/** What to show when planning work on an app: its linked apps (with how they connect), whether each is ticked,
 *  then any other ticked apps. */
export function affectsList(appKey: string, links: AppLinkView[], ticked: string[]): { key: string; note: string | null; dir: "out" | "in" | null; ticked: boolean }[] {
  const sides = sidesFor(appKey, links);
  const seen = new Set<string>();
  const out: { key: string; note: string | null; dir: "out" | "in" | null; ticked: boolean }[] = [];
  for (const s of sides) if (!seen.has(s.other)) { seen.add(s.other); out.push({ key: s.other, note: s.note, dir: s.dir, ticked: ticked.includes(s.other) }); }
  for (const k of ticked) if (!seen.has(k)) { seen.add(k); out.push({ key: k, note: null, dir: null, ticked: true }); }
  return out;
}
