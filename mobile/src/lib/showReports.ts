// Show reports on the phone (stage 7m): the Hub's /api/productions/[id]/show-reports, read on the phone
// with the sections the Hub's reader pulls out (**Heading** then the text), flagged sections first.
export type ShowReport = {
  id: number; reportDate: string; venue: string | null; performance: string | null; performanceNumber: number | null;
  attendance: number | null; houseCapacity: number | null; runningTime: string | null; playingTime: string | null;
  notes: string | null; flags: string | null; emailSubject: string | null; productionMatched: boolean; rawPdf: boolean | null;
  createdByUser: { id: number; name: string } | null;
};

export const reportsKey = (showId: string | number) => `show-reports-${showId}`;

/** The flagged section headings on a report. */
export function flagsOf(r: Pick<ShowReport, "flags">): string[] {
  try { const v = JSON.parse(r.flags ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}

/** Short names for the long headings, for chips. */
export const shortFlag = (f: string) => (f === "Health & Safety / Incidents" ? "H&S" : f === "Covers & Absences" ? "Covers" : f);

/** The report's notes split into sections: { heading, body }, or { heading: null } for text before the first heading. */
export function sectionsOf(notes: string | null): { heading: string | null; body: string }[] {
  if (!notes) return [];
  return ("\n" + notes).split(/\n+(?=\*\*[^*]+\*\*)/).filter((x) => x.trim()).map((part) => {
    const m = part.match(/^\*\*([^*]+)\*\*\n?([\s\S]*)/);
    if (!m) return { heading: null, body: part.trim() };
    return { heading: m[1].trim(), body: m[2].replace(/^\*\*\s*\n+/, "").trim() };
  }).filter((x) => x.body);
}

/** "812 of 1,100 (74%)" */
export function houseLine(r: Pick<ShowReport, "attendance" | "houseCapacity">): string | null {
  if (r.attendance == null) return null;
  const a = r.attendance.toLocaleString("en-GB");
  return r.houseCapacity ? `${a} of ${r.houseCapacity.toLocaleString("en-GB")} (${Math.round((r.attendance / r.houseCapacity) * 100)}%)` : a;
}
