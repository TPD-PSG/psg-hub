// Replacing TeamTrack, stage 6 (7 Dec 2026): reading a TeamTrack freelancer export (CSV). The export
// has people only: ID, First Name, Last Name, Email, Phone, Group, Skills, Jobs Worked, Shifts Worked,
// 12+ Hour Shifts Worked, Last Used. Toby's answers: "Crew" become casual crew; Production Carp and
// Production Electrics become freelancers (Carpenter, Electrician); everyone comes in, with their
// TeamTrack history as a note. Nothing is guessed: odd emails and phone numbers are flagged, not fixed.
// No database here, so the tests use it directly.

/** CSV cells, quotes and all. Short rows are padded by the reader. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(x => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(x => x.trim() !== "")) rows.push(row);
  return rows;
}

export const GROUPS: Record<string, { workerType: "crew" | "freelancer"; discipline: string }> = {
  crew: { workerType: "crew", discipline: "Crew" },
  "production carp": { workerType: "freelancer", discipline: "Carpenter" },
  "production electrics": { workerType: "freelancer", discipline: "Electrician" },
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
// Endings that are almost always a typo of a real one (flagged, never changed)
const ODD_ENDINGS = /\.(con|cmo|cm|om|comm|ccom|cpm|vom|couk)$/i;

export function cleanEmail(raw: string): { email: string | null; problem: string | null } {
  const e = raw.trim().toLowerCase();
  if (!e) return { email: null, problem: null };
  if (!EMAIL.test(e)) return { email: null, problem: `"${raw.trim()}" isn't an email address: left off` };
  if (ODD_ENDINGS.test(e)) return { email: e, problem: `"${e}" looks mistyped: check it before sending them an app invite` };
  return { email: e, problem: null };
}

/** UK mobiles to 07xxx xxxxxx (a missing 0, or +44); anything else kept as typed and flagged. */
export function cleanPhone(raw: string): { phone: string | null; problem: string | null } {
  const t = raw.trim();
  if (!t) return { phone: null, problem: null };
  let d = t.replace(/[^\d+]/g, "");
  if (d.startsWith("+44")) d = "0" + d.slice(3);
  else if (d.startsWith("0044")) d = "0" + d.slice(4);
  else if (/^7\d{9}$/.test(d)) d = "0" + d;
  if (/^07\d{9}$/.test(d)) return { phone: `${d.slice(0, 5)} ${d.slice(5)}`, problem: null };
  if (/^0[1-9]\d{8,9}$/.test(d)) return { phone: d, problem: null };
  return { phone: t, problem: `Phone "${t}" isn't a UK number: kept as it is` };
}

const ukDate = (s: string) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim()); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const nice = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const num = (s: string | undefined) => (s && /^\d+$/.test(s.trim()) ? Number(s.trim()) : 0);

export type TeamtrackRow = {
  line: number; teamtrackId: number; name: string; email: string | null; phone: string | null;
  workerType: "crew" | "freelancer"; discipline: string; group: string; skills: string[];
  jobs: number; shifts: number; longShifts: number; lastUsed: string | null; note: string; problems: string[];
};

/** The TeamTrack history line that goes on their profile. */
export function historyNote(r: { teamtrackId: number; jobs: number; shifts: number; longShifts: number; lastUsed: string | null; group: string }) {
  const worked = r.jobs ? `${r.jobs} job${r.jobs === 1 ? "" : "s"}, ${r.shifts} shift${r.shifts === 1 ? "" : "s"} (${r.longShifts} over 12 hours), last used ${r.lastUsed ? nice(r.lastUsed) : "unknown"}` : "never booked in TeamTrack";
  return `From TeamTrack (ID ${r.teamtrackId}, group "${r.group}"): ${worked}.`;
}

/** Read the whole export: the rows, and anything that stops the file being read. */
export function readTeamtrack(text: string): { rows: TeamtrackRow[]; skipped: { line: number; why: string }[] } | { error: string } {
  const all = parseCsv(text);
  if (!all.length) return { error: "The file is empty" };
  const head = all[0].map(h => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const need = ["id", "first name", "last name", "email", "phone", "group"];
  const missing = need.filter(n => col(n) < 0);
  if (missing.length) return { error: `This doesn't look like a TeamTrack freelancer export: no ${missing.join(", ")} column` };
  const rows: TeamtrackRow[] = [], skipped: { line: number; why: string }[] = [];
  const seen = new Set<number>();
  all.slice(1).forEach((cells, i) => {
    const line = i + 2, get = (n: string) => (col(n) >= 0 ? (cells[col(n)] ?? "").trim() : "");
    const id = num(get("id"));
    const name = `${get("first name")} ${get("last name")}`.replace(/\s+/g, " ").trim();
    if (!id) return skipped.push({ line, why: "No TeamTrack ID" });
    if (!name) return skipped.push({ line, why: "No name" });
    if (seen.has(id)) return skipped.push({ line, why: `TeamTrack ID ${id} is in the file twice` });
    seen.add(id);
    const group = get("group");
    const g = GROUPS[group.toLowerCase()];
    const problems: string[] = [];
    if (!g) problems.push(`Group "${group || "none"}" isn't one we know: brought in as crew`);
    const e = cleanEmail(get("email")), p = cleanPhone(get("phone"));
    if (e.problem) problems.push(e.problem);
    if (p.problem) problems.push(p.problem);
    if (!e.email && !p.phone) problems.push("No email or phone");
    const r = {
      line, teamtrackId: id, name, email: e.email, phone: p.phone, workerType: g?.workerType ?? "crew" as const, discipline: g?.discipline ?? "Crew", group: group || "none",
      skills: get("skills").split(/[;,|]/).map(x => x.trim()).filter(Boolean).slice(0, 20),
      jobs: num(get("jobs worked")), shifts: num(get("shifts worked")), longShifts: num(get("12+ hour shifts worked")), lastUsed: ukDate(get("last used")), problems,
    };
    rows.push({ ...r, note: historyNote(r) });
  });
  return { rows, skipped };
}
