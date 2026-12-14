// Marketing content mix and results by post (14 Dec 2026). Pure, so the test runs it.
// Mix: what each post is about (shows, the brand, crew, behind the scenes), set by hand or worked out
// from where it came from. Results: each posted post's reach, engagement and clicks, totted up by
// post, platform, show and month.

export const CONTENT_TYPES = [
  { key: "shows", label: "Shows", color: "#3b82f6" },
  { key: "brand", label: "Brand", color: "#a855f7" },
  { key: "crew", label: "Crew", color: "#f59e0b" },
  { key: "behind_scenes", label: "Behind the scenes", color: "#10b981" },
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number]["key"];
export const isContentType = (v: unknown): v is ContentType => CONTENT_TYPES.some(t => t.key === v);

const has = (tags: string | null | undefined, words: string[]) => {
  const t = (tags ?? "").toLowerCase();
  return words.some(w => t.includes(w));
};

/** What a post is about: set by hand, else from its tags, where it came from, or its show. */
export function contentTypeOf(p: { contentType?: string | null; sourceType?: string | null; productionId?: number | null; tags?: string | null }): ContentType {
  if (isContentType(p.contentType)) return p.contentType;
  if (has(p.tags, ["behind", "bts", "workshop", "build"])) return "behind_scenes";
  if (has(p.tags, ["crew", "team", "people", "hiring"])) return "crew";
  switch (p.sourceType) {
    case "new_team": return "crew";
    case "tws_build": case "rental_stock": return "behind_scenes";
    case "show_closed": return "shows";
    case "tender_won": case "deal_won": return "brand";
  }
  return p.productionId ? "shows" : "brand";
}

export type MixPost = { type: ContentType; posted: boolean };
/** Counts and shares of each type, and what's out of balance: a type with none, or one over 60%. */
export function mixOf(posts: MixPost[]) {
  const total = posts.length;
  const rows = CONTENT_TYPES.map(t => {
    const mine = posts.filter(p => p.type === t.key);
    return { key: t.key, label: t.label, color: t.color, posted: mine.filter(p => p.posted).length, planned: mine.filter(p => !p.posted).length, count: mine.length, share: total ? Math.round((mine.length / total) * 100) : 0 };
  });
  const warnings: string[] = [];
  if (total >= 4) {
    for (const r of rows) if (!r.count) warnings.push(`Nothing about ${r.label.toLowerCase()}`);
    const top = rows.reduce((a, b) => (b.count > a.count ? b : a));
    if (top.count / total > 0.6) warnings.push(`${top.label} is ${top.share}% of everything: mix it up`);
  }
  return { total, rows, warnings };
}

export type ResultPost = { id: number; title: string; channel: string | null; show: string | null; showId: number | null; month: string; reach: number; engagement: number; clicks: number; hasFigures: boolean };
/** Engagement as a share of reach, one decimal place; null with no reach. */
export const rate = (engagement: number, reach: number) => (reach > 0 ? Math.round((engagement / reach) * 1000) / 10 : null);

type Group = { key: string; label: string; posts: number; withFigures: number; reach: number; engagement: number; clicks: number; rate: number | null };
export function groupBy(posts: ResultPost[], keyOf: (p: ResultPost) => string, labelOf: (k: string) => string): Group[] {
  const m = new Map<string, Group>();
  for (const p of posts) {
    const k = keyOf(p);
    const g = m.get(k) ?? { key: k, label: labelOf(k), posts: 0, withFigures: 0, reach: 0, engagement: 0, clicks: 0, rate: null };
    g.posts++;
    if (p.hasFigures) { g.withFigures++; g.reach += p.reach; g.engagement += p.engagement; g.clicks += p.clicks; }
    m.set(k, g);
  }
  return [...m.values()].map(g => ({ ...g, rate: rate(g.engagement, g.reach) })).sort((a, b) => b.engagement - a.engagement || b.posts - a.posts);
}

/** Typed-in figures: whole numbers, 0 or more. */
export function readFigures(b: Record<string, unknown>): { reach: number; engagement: number; clicks: number } | { error: string } {
  const out: Record<string, number> = {};
  for (const k of ["reach", "engagement", "clicks"]) {
    const v = b[k] === "" || b[k] == null ? 0 : Number(b[k]);
    if (!Number.isFinite(v) || v < 0) return { error: `${k[0].toUpperCase()}${k.slice(1)} must be 0 or more` };
    out[k] = Math.round(v);
  }
  return out as { reach: number; engagement: number; clicks: number };
}

/** Pulled figures from each platform's answer. */
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
type Insights = { data?: { name: string; values?: { value: unknown }[]; total_value?: { value: unknown } }[] };
const insight = (r: Insights, name: string) => { const m = r.data?.find(x => x.name === name); return num(m?.total_value?.value ?? m?.values?.[0]?.value); };
export function linkedinFigures(r: { elements?: { totalShareStatistics?: Record<string, unknown> }[] }) {
  const s = r.elements?.[0]?.totalShareStatistics ?? {};
  return { reach: num(s.uniqueImpressionsCount) || num(s.impressionCount), engagement: num(s.likeCount) + num(s.commentCount) + num(s.shareCount), clicks: num(s.clickCount) };
}
export function facebookFigures(ins: Insights, post: { reactions?: { summary?: { total_count?: unknown } }; comments?: { summary?: { total_count?: unknown } }; shares?: { count?: unknown } }) {
  return { reach: insight(ins, "post_impressions_unique"), engagement: num(post.reactions?.summary?.total_count) + num(post.comments?.summary?.total_count) + num(post.shares?.count), clicks: insight(ins, "post_clicks") };
}
export function instagramFigures(ins: Insights) {
  return { reach: insight(ins, "reach"), engagement: insight(ins, "total_interactions"), clicks: 0 };
}
