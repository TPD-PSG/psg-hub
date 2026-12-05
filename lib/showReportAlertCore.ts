// "A show report came in" notification (5 Dec 2026): the title and summary sent to the show's team
// in the Hub, by email, WhatsApp or Teams, as each person chooses (kind "show_report"). The summary
// leads with the numbers, then the notes that matter most (health & safety, covers, general), so
// the short WhatsApp version still carries them. Alias-free so tests can import it.

export type ReportForAlert = {
  id: number; reportDate: Date | string; venue?: string | null; performance?: string | null; performanceNumber?: number | null;
  attendance?: number | null; houseCapacity?: number | null; runningTime?: string | null; playingTime?: string | null; notes?: string | null;
};

// Most important first; anything else follows in the report's own order. Timings are left out:
// the running and playing times are in the first line.
const ORDER = ["health", "covers", "general", "audience"];
const rank = (h: string) => { const i = ORDER.findIndex(k => h.toLowerCase().includes(k)); return i < 0 ? ORDER.length : i; };

/** The notes' sections as "Heading: text", most important first. */
export function noteSections(notes: string | null | undefined) {
  const out: { heading: string; text: string }[] = [];
  let cur: { heading: string; lines: string[] } | null = null;
  const done = () => { if (cur) { const text = cur.lines.join(" ").replace(/\s+/g, " ").trim(); if (text && !/^timings?$/i.test(cur.heading)) out.push({ heading: cur.heading, text }); } };
  for (const raw of (notes ?? "").split("\n")) {
    const h = raw.trim().match(/^\*\*(.+?)\*\*:?$/) ?? raw.trim().match(/^#+\s*(.+)$/);
    if (h) { done(); cur = { heading: h[1].trim(), lines: [] }; continue; }
    if (raw.trim()) (cur ??= { heading: "Notes", lines: [] }).lines.push(raw.trim().replace(/^[-•*]\s*/, ""));
  }
  done();
  return out.map((s, i) => ({ ...s, i })).sort((a, b) => rank(a.heading) - rank(b.heading) || a.i - b.i).map(({ heading, text }) => ({ heading, text }));
}

const when = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });

export function reportAlert(showName: string, r: ReportForAlert, productionId: number) {
  const slot = [r.performanceNumber ? `show ${r.performanceNumber}` : null, r.performance].filter(Boolean).join(", ");
  // Short title (WhatsApp shows 60 characters of it); the show number and slot open the summary
  const title = `${showName}: show report, ${when(r.reportDate)}`;
  const pct = r.attendance != null && r.houseCapacity ? ` (${Math.round((r.attendance / r.houseCapacity) * 100)}%)` : "";
  const stats = [
    slot ? slot[0].toUpperCase() + slot.slice(1) : null,
    r.attendance != null ? `House ${r.attendance.toLocaleString("en-GB")}${r.houseCapacity ? `/${r.houseCapacity.toLocaleString("en-GB")}` : ""}${pct}` : null,
    r.runningTime ? `running ${r.runningTime}` : null,
    r.playingTime ? `playing ${r.playingTime}` : null,
  ].filter(Boolean).join(", ");
  const sections = noteSections(r.notes).map(s => `${s.heading}: ${s.text}`);
  // The venue sits right under the show and date
  const body = [r.venue?.trim() || null, stats ? `${stats}.` : null, ...sections].filter(Boolean).join("\n").slice(0, 1000) || "No notes in the report.";
  return { title, body, link: `/productions/${productionId}?section=reports&report=${r.id}` };
}

/** The alert when a report email could be for any of several same-named shows (sent once per email). */
export function whichShowAlert(show: { id: number; name: string; place: string | null }, others: { place: string | null }[], subject: string, from: string | null) {
  const elsewhere = others.map(o => o.place).filter(Boolean);
  return {
    title: `${show.name.trim()}: which show is this report for?`,
    body: `A show report${from ? ` from ${from}` : ""} ("${subject}") could be for ${show.place ? `this show at ${show.place}` : "this show"} or ${elsewhere.length ? `the one at ${elsewhere.join(" or ")}` : "another of the same name"}. Choose on the Reports tab and it's filed straight away.`,
    link: `/productions/${show.id}?section=reports`,
  };
}

/** Someone who chose "all shows I can see" for show reports (6 Dec 2026): do they see this show?
 *  Same rule as opening it: admins see every show; other staff need all-productions access, the
 *  show's company in their companies (null = every company), and the Reports tab not hidden. */
export function watcherSees(w: { role: string; allProductions: boolean; reportsHidden: boolean; limit: number[] | null }, entityId: number | null | undefined) {
  if (w.role === "admin") return true;
  if (w.role !== "member" || !w.allProductions || w.reportsHidden) return false;
  return w.limit === null || (entityId != null && w.limit.includes(entityId));
}
