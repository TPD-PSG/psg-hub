// PSG mailing list stage 6 (19 Dec 2026): the monthly Apps newsletter, the parts with no database.
// Toby's answers: the Hub drafts it on the 1st from each app's releases that month; an app with none gets a short
// "Coming soon" line from its roadmap's Now and Next cards; he edits and approves it, and it goes as soon as he does
// (no fixed send day). Each person gets the intro and only the parts for the apps they've ticked.

export type IssuePart = { brandId: number; title: string; body: string; from: "releases" | "roadmap" | "typed" };
export type DraftApp = {
  brandId: number;
  name: string;
  releases: { version: string; notes: string }[];
  roadmap: { column: string; title: string }[];
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12" → "December 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return MONTHS[m - 1] ? `${MONTHS[m - 1]} ${y}` : month;
}

/** The month before "YYYY-MM". */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Is it time to draft the issue for last month? On the 1st to the 7th of a month (so a server that was down on the
 *  1st still drafts it), and only if there isn't one already. */
export const draftDue = (ukDay: number, exists: boolean) => !exists && ukDay >= 1 && ukDay <= 7;

/** Release notes, one per line, as a tidy list: bullets and blank lines dropped, repeats once, at most 8. */
function noteLines(releases: DraftApp["releases"]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of releases) for (const raw of r.notes.split(/\r?\n/)) {
    const l = raw.replace(/^\s*[-*•]\s*/, "").trim();
    if (!l || seen.has(l.toLowerCase())) continue;
    seen.add(l.toLowerCase());
    out.push(l);
  }
  return out.slice(0, 8);
}

/** One part per app: its releases that month, else "Coming soon" from its roadmap (Now first, then Next, at most 3),
 *  else no part at all. */
export function draftParts(apps: DraftApp[]): IssuePart[] {
  const parts: IssuePart[] = [];
  for (const a of apps) {
    const notes = noteLines(a.releases);
    if (notes.length) { parts.push({ brandId: a.brandId, title: a.name, body: `New this month:\n\n${notes.map(n => `- ${n}`).join("\n")}`, from: "releases" }); continue; }
    const soon = [...a.roadmap.filter(r => r.column === "now"), ...a.roadmap.filter(r => r.column === "next")].map(r => r.title.trim()).filter(Boolean).slice(0, 3);
    if (soon.length) parts.push({ brandId: a.brandId, title: a.name, body: `Coming soon:\n\n${soon.map(t => `- ${t}`).join("\n")}`, from: "roadmap" });
  }
  return parts;
}

/** The draft's subject and intro, for Toby to change. */
export function draftWords(month: string): { subject: string; intro: string } {
  return {
    subject: `PSG apps: what's new, ${monthLabel(month)}`,
    intro: `Here's what changed in your PSG apps in ${monthLabel(month)}, and what's coming next. Reply to this email if you have any questions or ideas.`,
  };
}

export function partsOf(s: string | null | undefined): IssuePart[] {
  try {
    const v = JSON.parse(s ?? "[]");
    return Array.isArray(v) ? v.filter(p => p && Number.isInteger(p.brandId) && typeof p.title === "string" && typeof p.body === "string") : [];
  } catch { return []; }
}

/** The parts one person gets: only their ticked apps, in the issue's order. */
export const partsFor = (parts: IssuePart[], brandIds: number[]) => parts.filter(p => brandIds.includes(p.brandId));

/** The email's text: the intro, then a "## App" heading and its words for each part. */
export function issueBody(intro: string, parts: IssuePart[]): string {
  return [intro.trim(), ...parts.map(p => `## ${p.title}\n\n${p.body.trim()}`)].join("\n\n");
}

/** Why they get it, for the footer: their apps by name. */
export function appsReason(parts: IssuePart[]): string {
  const names = parts.map(p => p.title);
  const list = names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `You get this because you use or asked about ${list}.`;
}

/** An edit from the page: a subject, the intro and the parts. Parts for apps that aren't app brands, and empty ones,
 *  are dropped (that's how a part is taken out). */
export function issueInput(b: unknown, appBrandIds: number[]): { subject: string; intro: string; parts: IssuePart[] } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const subject = typeof o.subject === "string" ? o.subject.trim().replace(/\s+/g, " ").slice(0, 150) : "";
  const intro = typeof o.intro === "string" ? o.intro.trim().slice(0, 4000) : "";
  if (!subject) return { error: "Give it a subject line" };
  if (!intro) return { error: "Write a line or two to start it" };
  const seen = new Set<number>();
  const parts: IssuePart[] = [];
  for (const p of Array.isArray(o.parts) ? o.parts : []) {
    const r = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    const brandId = Number(r.brandId);
    const body = typeof r.body === "string" ? r.body.trim().slice(0, 6000) : "";
    const title = typeof r.title === "string" ? r.title.trim().slice(0, 80) : "";
    if (!appBrandIds.includes(brandId) || seen.has(brandId) || !body || !title) continue;
    seen.add(brandId);
    const from = r.from === "releases" || r.from === "roadmap" ? r.from : "typed";
    parts.push({ brandId, title, body, from });
  }
  if (!parts.length) return { error: "Keep at least one app's part" };
  return { subject, intro, parts };
}
