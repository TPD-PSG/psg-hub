// Which production a show-report email belongs to (alias-free so tests can import it).
// 1. The subject names the show. Names are compared without stray spaces; the longest matching
//    name wins, so "Jack and the Beanstalk DRAG" isn't taken for "Jack and the Beanstalk".
// 2. Several shows can share a name and run at once (two Sleeping Beautys, Dec 2026). Then, in turn:
//    the sender (if their earlier reports all went to one of them), the venue or town named in the
//    subject or email, then the venue the report itself gives. If none settles it, the Hub asks
//    (Hub Settings → Report emails not imported) rather than guess.

export type ShowForMatch = { id: number; name: string; places?: string[] };

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, " ").replace(/\s+/g, " ").trim();

/** Every show whose name is in the subject, keeping only the best (longest) match. */
export function matchCandidates<T extends ShowForMatch>(subject: string, productions: T[]): T[] {
  const s = ` ${norm(subject)} `;
  const has = (t: string) => !!t && s.includes(` ${t} `);
  // The full name, else a part split on " - " or " – " of 5+ letters ("Curious Incident - UK Tour")
  const hits: { p: T; score: number }[] = [];
  for (const p of productions) {
    const full = norm(p.name);
    if (has(full)) { hits.push({ p, score: 1000 + full.length }); continue; }
    const part = p.name.split(/\s[–-]\s/).map(norm).filter(x => x.length >= 5 && has(x)).sort((a, b) => b.length - a.length)[0];
    if (part) hits.push({ p, score: part.length });
  }
  if (!hits.length) return [];
  const best = Math.max(...hits.map(h => h.score));
  return hits.filter(h => h.score === best).map(h => h.p);
}

// Words that say nothing about which venue it is
const COMMON = new Set(["theatre", "theater", "the", "centre", "center", "arts", "hall", "playhouse", "house", "new", "royal", "grand", "studio", "of", "and", "&"]);
const placeWords = (place: string) => norm(place).split(" ").filter(w => w.length >= 4 && !COMMON.has(w));

/** Whether a place (a venue name or town) is named in this text: the whole name, or a distinctive word of it. */
export function namesPlace(text: string, place: string) {
  const t = ` ${norm(text)} `, p = norm(place);
  if (p.length >= 4 && t.includes(` ${p} `)) return true;
  return placeWords(place).some(w => t.includes(` ${w} `));
}

/** The only show among these whose places are named in the text, else null. */
export function byPlace<T extends ShowForMatch>(shows: T[], texts: (string | null | undefined)[]): T | null {
  const text = texts.filter(Boolean).join(" \n ");
  if (!text.trim()) return null;
  const hit = shows.filter(s => (s.places ?? []).some(p => p && namesPlace(text, p)));
  return hit.length === 1 ? hit[0] : null;
}

/** The only show among these that this sender's earlier reports went to, else null. */
export function bySender<T extends ShowForMatch>(shows: T[], sentTo: Set<number>): T | null {
  const hit = shows.filter(s => sentTo.has(s.id));
  return hit.length === 1 ? hit[0] : null;
}

export type Decision = { id: number; by: "name" | "sender" | "email" | "report" } | null;

/** Decide before reading the report: by name alone, the sender, or the email's own words. */
export function decideBeforeReading(shows: ShowForMatch[], sentTo: Set<number>, emailText: (string | null | undefined)[]): Decision {
  if (shows.length === 1) return { id: shows[0].id, by: "name" };
  const s = bySender(shows, sentTo);
  if (s) return { id: s.id, by: "sender" };
  const e = byPlace(shows, emailText);
  return e ? { id: e.id, by: "email" } : null;
}

/** After reading it: the venue the report gives. */
export function decideFromReport(shows: ShowForMatch[], reportVenues: (string | null | undefined)[]): Decision {
  const r = byPlace(shows, reportVenues);
  return r ? { id: r.id, by: "report" } : null;
}

/** A show's places on a date: its venue (name and town), and any tour stop on then (all stops if none are dated). */
export function placesFor(p: {
  venue?: string | null; venueRef?: { name: string; city?: string | null } | null;
  tourStops?: { startDate?: Date | string | null; endDate?: Date | string | null; venue: { name: string; city?: string | null } }[];
}, at: Date | string) {
  const t = new Date(at).getTime(), DAY = 86400e3;
  const stops = p.tourStops ?? [];
  const on = stops.filter(s => s.startDate && t >= new Date(s.startDate).getTime() - DAY && t <= new Date(s.endDate ?? s.startDate).getTime() + 2 * DAY);
  const use = on.length ? on : stops.some(s => s.startDate) ? [] : stops;
  return [p.venue, p.venueRef?.name, p.venueRef?.city, ...use.flatMap(s => [s.venue.name, s.venue.city])].filter((x): x is string => !!x && !!x.trim());
}
