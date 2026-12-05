// Which production a show-report email belongs to, from its subject (alias-free so tests can import it).
// Names are compared without stray spaces ("Sleeping Beauty " was missed on 5 Dec 2026). The longest
// matching name wins, so "Jack and the Beanstalk DRAG" isn't taken for "Jack and the Beanstalk".
// When two shows share that name, the one running when the email came wins, then one with dates
// (a set-up show, not an empty duplicate), then the older one.
export type ShowForMatch = { id: number; name: string; startDate?: Date | string | null; endDate?: Date | string | null };

const DAY = 86400e3;

export function matchProduction(subject: string, productions: ShowForMatch[], receivedAt?: Date | string | null): number | null {
  const s = subject.toLowerCase().replace(/\s+/g, " ");
  const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
  // Each show's best match: the full name, else a part split on " - " or " – " of 5+ letters
  // (e.g. "Curious Incident - UK Tour" → "Curious Incident"); full names beat parts
  const hits: { p: ShowForMatch; score: number }[] = [];
  for (const p of productions) {
    const full = norm(p.name);
    if (full && s.includes(full)) { hits.push({ p, score: 1000 + full.length }); continue; }
    const part = p.name.split(/\s[–-]\s/).map(norm).filter(x => x.length >= 5 && s.includes(x)).sort((a, b) => b.length - a.length)[0];
    if (part) hits.push({ p, score: part.length });
  }
  if (!hits.length) return null;
  const best = Math.max(...hits.map(h => h.score));
  const at = receivedAt ? new Date(receivedAt).getTime() : Date.now();
  const time = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : NaN);
  // Running: from a week before opening (previews, tech) to a week after closing
  const running = (p: ShowForMatch) => {
    const a = time(p.startDate), b = time(p.endDate);
    return !isNaN(a) && at >= a - 7 * DAY && (isNaN(b) || at <= b + 7 * DAY);
  };
  const rank = (p: ShowForMatch) => (running(p) ? 2 : 0) + (p.startDate ? 1 : 0);
  return hits.filter(h => h.score === best).map(h => h.p).sort((a, b) => rank(b) - rank(a) || a.id - b.id)[0].id;
}
