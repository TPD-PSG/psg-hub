// End of build recap (roadmap idea from TWS, 2 Dec 2026). Shared by the server and the pages.

export const LESSON_KINDS = ["problem", "went_well", "lesson"] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];
export const LESSON_LABELS: Record<LessonKind, string> = { problem: "Problem", went_well: "Worked well", lesson: "Lesson for next time" };
export const TEXT_MAX = 2000;

/** The space pages the lessons banner can show on (each person picks their own). */
export const BANNER_PAGES = [
  { key: "home", label: "Home", path: "" },
  { key: "my-work", label: "My work", path: "/my-work" },
  { key: "board", label: "Build board", path: "/board" },
  { key: "jobs", label: "Build jobs", path: "/jobs" },
  { key: "planner", label: "Planner", path: "/planner" },
  { key: "quotes", label: "Quotes", path: "/quotes" },
  { key: "materials", label: "Materials & kit", path: "/materials" },
] as const;
export type BannerPage = (typeof BANNER_PAGES)[number]["key"];

/** Which banner page a path inside a space is, if any. */
export function bannerPageFor(pathname: string, slug: string): BannerPage | null {
  const base = `/spaces/${slug}`;
  if (!pathname.startsWith(base)) return null;
  const rest = pathname.slice(base.length).replace(/\/$/, "");
  if (rest === "") return "home";
  const hit = BANNER_PAGES.find(p => p.path && (rest === p.path || rest.startsWith(`${p.path}/`)));
  return hit ? hit.key : null;
}

/** A recap entry from a request body, or why it can't be saved. */
export function parseLesson(body: unknown): { kind: LessonKind; text: string; fix: string | null } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const kind = LESSON_KINDS.find(k => k === b.kind);
  if (!kind) return { error: "Choose problem, worked well or lesson" };
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) return { error: kind === "problem" ? "Say what the problem was" : "Write something first" };
  if (text.length > TEXT_MAX) return { error: `Keep it under ${TEXT_MAX} characters` };
  const fix = kind === "problem" && typeof b.fix === "string" && b.fix.trim() ? b.fix.trim() : null;
  if (fix && fix.length > TEXT_MAX) return { error: `Keep the fix under ${TEXT_MAX} characters` };
  return { kind, text, fix };
}

/** The pages a person has the banner on, for one space, from their saved preferences. */
export function bannerPagesFrom(prefs: Record<string, unknown>, slug: string): BannerPage[] {
  const all = prefs.lessonBanner;
  const list = all && typeof all === "object" ? (all as Record<string, unknown>)[slug] : null;
  return Array.isArray(list) ? BANNER_PAGES.map(p => p.key).filter(k => list.includes(k)) : [];
}
