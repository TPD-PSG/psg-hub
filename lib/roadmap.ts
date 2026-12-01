// The roadmap is one shared list: the main Hub and every company space see the same items.
// Items raised from a space remember it (entityId) so both sides can see where an idea came from.
export const ROADMAP_STATUSES = ["idea", "planned", "in_progress", "done", "wont_do"];
export const ROADMAP_CATEGORIES = ["general", "feature", "improvement", "bug", "infrastructure"];
export const ROADMAP_INCLUDE = {
  createdByUser: { select: { id: true, name: true, avatarUrl: true } },
  entity: { select: { id: true, name: true, shortName: true } },
} as const;

/** How long a title and details can be (shown as counters on the forms). Over the limit is refused
 *  with a message, never cut short (roadmap, 1 Dec: details over 4,000 characters were lost). */
export const ROADMAP_TITLE_MAX = 200;
export const ROADMAP_BODY_MAX = 10000;

/** Why a title or details are too long to save, or null. */
export function roadmapTooLong(body: Record<string, unknown>): string | null {
  const t = typeof body.title === "string" ? body.title.trim() : "";
  const b = typeof body.body === "string" ? body.body.trim() : "";
  if (t.length > ROADMAP_TITLE_MAX) return `Keep the title to ${ROADMAP_TITLE_MAX} characters (it's ${t.length}); put the rest in the details`;
  if (b.length > ROADMAP_BODY_MAX) return `The details are ${b.length.toLocaleString("en-GB")} characters, over the ${ROADMAP_BODY_MAX.toLocaleString("en-GB")} limit. Nothing was saved: shorten them and try again.`;
  return null;
}

/** The fields a create or edit may set, cleaned. */
export function roadmapFields(body: Record<string, unknown>, creating: boolean) {
  const d: Record<string, unknown> = {};
  if (body.title !== undefined || creating) {
    const t = String(body.title ?? "").trim();
    if (!t) return { error: "Give it a title" };
    if (t.length > ROADMAP_TITLE_MAX) return { error: `Keep the title to ${ROADMAP_TITLE_MAX} characters (it's ${t.length}); put the rest in the details` };
    d.title = t;
  }
  if (body.body !== undefined) {
    const b = String(body.body ?? "").trim();
    if (b.length > ROADMAP_BODY_MAX) return { error: `The details are ${b.length.toLocaleString("en-GB")} characters, over the ${ROADMAP_BODY_MAX.toLocaleString("en-GB")} limit. Nothing was saved: shorten them and try again.` };
    d.body = b || null;
  }
  if (body.category !== undefined) {
    if (!ROADMAP_CATEGORIES.includes(String(body.category))) return { error: "Unknown category" };
    d.category = body.category;
  }
  if (body.status !== undefined) {
    if (!ROADMAP_STATUSES.includes(String(body.status))) return { error: "Unknown status" };
    d.status = body.status;
  }
  return { data: d };
}
