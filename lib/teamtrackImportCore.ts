// Replacing TeamTrack, stage 6 (7 Dec 2026): reading a TeamTrack freelancer export (CSV). The export
// has people only: ID, First Name, Last Name, Email, Phone, Group, Skills, Jobs Worked, Shifts Worked,
// 12+ Hour Shifts Worked, Last Used. Toby's answers: "Crew" become casual crew; Production Carp and
// Production Electrics become freelancers (Carpenter, Electrician); everyone comes in, with their
// TeamTrack history as a note. Nothing is guessed: odd emails and phone numbers are flagged, not fixed.
// No database here, so the tests use it directly.
// 7 Dec 2026: the export with skills (Toby's second file) adds a row of TeamTrack skill numbers above the
// header, one column per skill (Basic / Good / Very Good / Expert, blank = No), "Do Not Use", "Jobs
// Worked To Date" and "Skill Notes". TeamTrack writes its last header cells without commas
// ("Video Crew""Skill Notes""), which runs the header into the first person: repairHeader fixes that.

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

/** TeamTrack's header line runs its last cells together ("A""B""\n"). Only the header line is touched. */
export function repairHeader(text: string): string {
  const lines = text.replace(/^\uFEFF/, "").split("\n");
  const i = lines.slice(0, 3).findIndex(l => /"ID","First Name"/i.test(l));
  if (i < 0) return text;
  lines[i] = lines[i].replace(/(?<=[^,])""(?=[^,\r])/g, '","').replace(/(?<=[^,])""(\r?)$/, '"$1');
  return lines.join("\n");
}

// Columns that aren't skills; every other column in the skills export is a skill
const NOT_SKILLS = new Set(["id", "first name", "last name", "email", "phone", "group", "skills", "jobs worked", "jobs worked to date", "shifts worked", "12+ hour shifts worked", "last used", "do not use", "skill notes"]);
const LEVEL_WORDS = ["no", "basic", "good", "very good", "expert"];
const levelOf = (v: string) => { const i = LEVEL_WORDS.indexOf(v.trim().toLowerCase().replace(/\s+/g, " ")); return i < 0 ? 0 : i; };

export type SkillCol = { col: number; name: string; teamtrackId: number | null };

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
  ratings: Record<number, number>; // skill column → level (1–4); blank or No left out
  skillNotes: string | null;
};

/** The TeamTrack history line that goes on their profile. */
export function historyNote(r: { teamtrackId: number; jobs: number; shifts: number; longShifts: number; lastUsed: string | null; group: string; hasShifts?: boolean }) {
  const shifts = r.hasShifts === false ? "" : `, ${r.shifts} shift${r.shifts === 1 ? "" : "s"} (${r.longShifts} over 12 hours)`;
  const worked = r.jobs ? `${r.jobs} job${r.jobs === 1 ? "" : "s"}${shifts}, last used ${r.lastUsed ? nice(r.lastUsed) : "unknown"}` : "never booked in TeamTrack";
  return `From TeamTrack (ID ${r.teamtrackId}, group "${r.group}"): ${worked}.`;
}

/** Read the whole export: the rows, and anything that stops the file being read. */
export function readTeamtrack(text: string): { rows: TeamtrackRow[]; skipped: { line: number; why: string }[]; skillCols: SkillCol[] } | { error: string } {
  const all = parseCsv(repairHeader(text));
  if (!all.length) return { error: "The file is empty" };
  // The header is the first row with ID and First Name; a row of skill numbers may sit above it
  const h = Math.max(0, all.slice(0, 3).findIndex(r => r.some(c => c.trim().toLowerCase() === "id") && r.some(c => c.trim().toLowerCase() === "first name")));
  const head = all[h].map(x => x.trim().toLowerCase());
  const ids = h > 0 ? all[h - 1] : [];
  const col = (n: string) => head.indexOf(n);
  const need = ["id", "first name", "last name", "email", "phone", "group"];
  const missing = need.filter(n => col(n) < 0);
  if (missing.length) return { error: `This doesn't look like a TeamTrack freelancer export: no ${missing.join(", ")} column` };
  const skillCols: SkillCol[] = all[h].map((name, col) => ({ col, name: name.trim().replace(/\s+/g, " "), teamtrackId: /^\d+$/.test((ids[col] ?? "").trim()) ? Number(ids[col].trim()) : null }))
    .filter(c => c.name && !NOT_SKILLS.has(c.name.toLowerCase()));
  const hasShifts = col("shifts worked") >= 0;
  const rows: TeamtrackRow[] = [], skipped: { line: number; why: string }[] = [];
  const seen = new Set<number>();
  all.slice(h + 1).forEach((cells, i) => {
    const line = i + h + 2, get = (n: string) => (col(n) >= 0 ? (cells[col(n)] ?? "").trim() : "");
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
    const dnu = get("do not use");
    if (dnu && !/^(no|0|false)$/i.test(dnu)) problems.push(`TeamTrack says "Do not use"${/^(yes|1|true|x)$/i.test(dnu) ? "" : `: ${dnu}`}`);
    const ratings: Record<number, number> = {};
    for (const sc of skillCols) { const lv = levelOf(cells[sc.col] ?? ""); if (lv) ratings[sc.col] = lv; }
    const notes = get("skill notes").slice(0, 2000);
    const r = {
      line, teamtrackId: id, name, email: e.email, phone: p.phone, workerType: g?.workerType ?? "crew" as const, discipline: g?.discipline ?? "Crew", group: group || "none",
      skills: get("skills").split(/[;,|]/).map(x => x.trim()).filter(Boolean).slice(0, 20),
      jobs: num(get("jobs worked")) || num(get("jobs worked to date")), ratings, skillNotes: notes || null, shifts: num(get("shifts worked")), longShifts: num(get("12+ hour shifts worked")), lastUsed: ukDate(get("last used")), problems,
    };
    rows.push({ ...r, note: historyNote({ ...r, hasShifts }) });
  });
  return { rows, skipped, skillCols };
}
