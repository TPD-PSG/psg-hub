// Group H&S import (11 Dec 2026): risk assessments brought in from PSG's Excel RAMS workbooks (and, in
// part 2, PDFs). The plain rules, safe for the browser and the tests: the shape one imported risk
// assessment takes, checking what comes back from the page before it's saved, and a first guess at a
// show phase. Only what the file says is taken: blanks stay blank for whoever reviews it.
import { PHASES, isPhase, type PhaseKey } from "./hsShowCore.ts";
import { AFFECTED } from "./hsRaCore.ts";

export type ImportedHazard = {
  hazard: string; effects: string | null;
  likelihood: number | null; severity: number | null;
  controls: string | null; furtherAction: string | null;
  revisedLikelihood: number | null; revisedSeverity: number | null;
};
export type ImportedRa = {
  source: string; // the sheet (or PDF pages) it came from
  number: string | null; // as numbered in the file, e.g. "2.1"
  title: string; location: string | null; description: string | null;
  affected: Record<string, boolean>;
  hazards: ImportedHazard[];
  assessedName: string | null; assessedPosition: string | null; assessedAt: string | null; // ISO date
};
export type ImportTarget = "register" | "pack" | "library";

/** Template words left in an unfilled copy: treated as blank. */
const PLACEHOLDERS = new Set(["production title", "venue", "pm name", "role", "x", "• x", "location:", "name", "date", "tbc"]);
const BULLET = /^[•·▪●*-]\s?/;
/** The text with its line breaks kept (one control measure a line), or null if it's blank or the template's own words. */
export const blankish = (s: string | null | undefined) => {
  let ls = (s ?? "").replace(/\r/g, "").split("\n").map(l => l.replace(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean);
  // Bulleted text that wraps onto a new line mid-sentence: join the wrapped part back onto its bullet.
  if (ls.length > 1 && BULLET.test(ls[0])) ls = ls.reduce<string[]>((out, l) => { if (BULLET.test(l) || !out.length) out.push(l); else out[out.length - 1] += ` ${l}`; return out; }, []);
  const t = ls.join("\n");
  return !t || PLACEHOLDERS.has(t.replace(/\s+/g, " ").toLowerCase()) ? null : t;
};

export const scoreOf = (v: unknown): number | null => { const n = Number(String(v ?? "").trim()); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };

/** "2.1 - Alcohol and Drugs" → number 2.1; "1A. COVID-19: Protocols" → 1A. */
export function splitNumber(s: string): { number: string | null; title: string } {
  const t = s.replace(/\s+/g, " ").trim();
  const m = /^(\d{1,2}(?:[A-Z]|\.\d{1,2}[a-z]?)?)\s*(?:[-–.:)]\s*|\s+)(.+)$/.exec(t);
  return m && !/^\d+$/.test(m[2]) ? { number: m[1], title: m[2].trim() } : { number: null, title: t };
}

/** A register ref from the file's number when it fits ("PSG 02.01" for 2.1), otherwise null (next free). */
export function refFromNumber(code: string, number: string | null): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})$/.exec(number ?? "");
  return m ? `${code} ${m[1].padStart(2, "0")}.${m[2].padStart(2, "0")}` : null;
}

/** A first guess at the show phase from the title; the production manager can change it before saving. */
export function guessPhase(title: string): PhaseKey {
  const t = title.toLowerCase();
  if (/get[- ]?in|fit[- ]?up|load[- ]?in|construction|rigging|flying|truck|unload/.test(t)) return "get_in";
  if (/get[- ]?out|strike|de-?rig/.test(t)) return "get_out";
  if (/tech(nical)? rehearsal|\btech\b|plotting|focus/.test(t)) return "tech";
  if (/rehears|choreograph|fight|workshop/.test(t)) return "rehearsals";
  if (/tour|transport|travel|driv|hotel|digs|vehicle|haulage/.test(t)) return "touring";
  return "performances";
}

/** Every phase a library RA's "phases" text names ("Get-in, rehearsals" → get-in and rehearsals; "All" → every
 *  phase), in the pack's order, to tick when it's added to a show. Nothing named: the fallback. */
export function phasesFrom(text: string | null | undefined, fallback: PhaseKey): PhaseKey[] {
  const t = (text ?? "").trim();
  if (!t) return [fallback];
  if (/^all\b/i.test(t)) return PHASES.map(p => p.key);
  const got = new Set(t.split(/,|;|\/|&|\band\b/i).map(s => s.trim()).filter(Boolean).map(guessPhase));
  return PHASES.map(p => p.key).filter(k => got.has(k));
}

/** Which phases a show's method statement belongs to (11 Dec): the phases of the RAs it's linked to,
 *  plus the phases its library original was written for. Empty when neither says. */
export function msPhaseKeys(raIds: number[], ras: { id: number; phase: string | null }[], libraryPhases?: string | null): PhaseKey[] {
  const got = new Set<string>(ras.filter(r => raIds.includes(r.id) && r.phase).map(r => r.phase as string));
  if (libraryPhases?.trim()) for (const k of phasesFrom(libraryPhases, "get_in")) got.add(k);
  return PHASES.map(p => p.key).filter(k => got.has(k));
}

const str = (v: unknown, max: number) => typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
const AFFECTED_KEYS = new Set<string>(AFFECTED.map(a => a.key));

/** What the page sends back to save: only well-formed assessments, trimmed to the field sizes. */
export function cleanImported(v: unknown): ImportedRa | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const title = str(o.title, 160);
  if (!title) return null;
  const hazards = (Array.isArray(o.hazards) ? o.hazards : []).slice(0, 60).map(h => {
    const x = (h && typeof h === "object" ? h : {}) as Record<string, unknown>;
    return {
      hazard: str(x.hazard, 2000) ?? "", effects: str(x.effects, 2000),
      likelihood: scoreOf(x.likelihood), severity: scoreOf(x.severity),
      controls: str(x.controls, 8000), furtherAction: str(x.furtherAction, 4000),
      revisedLikelihood: scoreOf(x.revisedLikelihood), revisedSeverity: scoreOf(x.revisedSeverity),
    };
  }).filter(h => h.hazard || h.controls);
  const affected: Record<string, boolean> = {};
  if (o.affected && typeof o.affected === "object") for (const [k, b] of Object.entries(o.affected)) if (AFFECTED_KEYS.has(k) && typeof b === "boolean") affected[k] = b;
  const at = str(o.assessedAt, 40);
  const atOk = at && !Number.isNaN(Date.parse(at)) && Date.parse(at) > Date.UTC(2000, 0, 1) ? new Date(at).toISOString() : null;
  return {
    source: str(o.source, 120) ?? "", number: str(o.number, 12), title,
    location: str(o.location, 200), description: str(o.description, 8000), affected, hazards,
    assessedName: str(o.assessedName, 120), assessedPosition: str(o.assessedPosition, 120), assessedAt: atOk,
  };
}

/** Why one can't be added as it stands (shown against it on the check screen). */
export function importProblems(ra: ImportedRa): string[] {
  const out: string[] = [];
  if (!ra.hazards.length) out.push("No hazards filled in");
  if (ra.hazards.some(h => !h.likelihood || !h.severity)) out.push("Some hazards have no score: fill them in before it's signed");
  return out;
}

export const isTarget = (v: unknown): v is ImportTarget => v === "register" || v === "pack" || v === "library";
export const phaseOrGuess = (v: unknown, title: string): PhaseKey => (isPhase(v) ? v : guessPhase(title));

// ── Part 2: PDFs read by the AI reader ──
export const PDF_MAX_BYTES = 20 * 1024 * 1024;
export const PDF_MAX_PAGES = 60;

/** What the AI reader sends back for each risk assessment in a PDF. Blanks come back as "" (text), 0 (scores)
 *  or "not stated" (who's affected), not null: the API allows at most 16 "or null" fields in one schema (14 Dec). */
type Said = "yes" | "no" | "not stated" | boolean | null;
export type AiRa = {
  pages: string | null; number: string | null; title: string | null; location: string | null; description: string | null;
  affected: { employees: Said; contractors: Said; public: Said; visitors: Said; pregnant: Said; young: Said };
  hazards: { hazard: string | null; effects: string | null; likelihood: number | null; severity: number | null; controls: string | null; furtherAction: string | null; revisedLikelihood: number | null; revisedSeverity: number | null }[];
  assessedName: string | null; assessedPosition: string | null; assessedDate: string | null;
};
export type AiAnswer = { isRiskAssessment: boolean; note: string | null; ras: AiRa[] };

// The schema the AI reader answers in. Every field required and none "or null", to stay inside the API's
// structured-output limits (16 union-type fields, 24 optional fields): blanks are "", 0 or "not stated".
// The note comes after the list (14 Dec): written first, the reader summarised there and stopped after a few hazards.
const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const text = (description?: string) => ({ type: "string", description: `${description ? description + "; " : ""}an empty string if the PDF doesn't say` });
const said = (what: string) => ({ type: "string", enum: ["yes", "no", "not stated"], description: `whether the PDF says ${what} are affected` });
const SCORE = "1 to 5, only if the PDF gives this score as a number on a 1–5 scale (or the matching word); otherwise 0. Never work it out from a combined risk factor or a different scale.";
const score = (which: string) => ({ type: "integer", description: `${which}: ${SCORE}` });
export const AI_SCHEMA = obj({
  isRiskAssessment: { type: "boolean", description: "false if this PDF isn't a risk assessment (or RAMS) at all" },
  ras: {
    type: "array",
    items: obj({
      pages: text("the PDF page or pages this assessment is on, e.g. '3' or '3–4'"),
      number: text("the assessment's own number as printed, e.g. '2.1' or '1A'"),
      title: text("the activity or operation assessed, as printed"),
      location: text(),
      description: text("the description of the activity, as printed"),
      affected: obj({ employees: said("employees or staff"), contractors: said("contractors"), public: said("members of the public"), visitors: said("visitors"), pregnant: said("pregnant women"), young: said("young people") }),
      hazards: {
        type: "array",
        items: obj({
          hazard: text(), effects: text("possible effects or harm"),
          likelihood: score("likelihood before controls"), severity: score("severity before controls"),
          controls: text("the control measures, one a line, worded as printed"),
          furtherAction: text("further action required and its timescale, as printed"),
          revisedLikelihood: score("likelihood after controls"), revisedSeverity: score("severity after controls"),
        }),
      },
      assessedName: text("the name of whoever assessed or wrote it, as printed"),
      assessedPosition: text(),
      assessedDate: text("the date it was assessed or signed, as YYYY-MM-DD, only if printed"),
    }),
  },
  note: text("written last, after every hazard: anything the person checking should know, in a sentence or two, e.g. 'Scores use a 1–3 scale, so they're left blank' or 'Pages 5–6 are a method statement, not read'"),
});

/** The AI's answer as risk assessments for the check screen: only well-formed ones, blanks left blank. */
export function fromAiAnswer(a: unknown): { ras: ImportedRa[]; note: string | null } {
  const o = (a && typeof a === "object" ? a : {}) as Partial<AiAnswer>;
  const note = typeof o.note === "string" && o.note.trim() ? o.note.trim().slice(0, 600) : null;
  if (o.isRiskAssessment === false) return { ras: [], note: note ?? "This PDF doesn't look like a risk assessment" };
  const ras: ImportedRa[] = [];
  for (const r of Array.isArray(o.ras) ? o.ras.slice(0, 120) : []) {
    if (!r || typeof r !== "object") continue;
    const affected: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(r.affected ?? {})) { const b = v === "yes" ? true : v === "no" ? false : v; if (typeof b === "boolean") affected[k] = b; }
    const date = typeof r.assessedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.assessedDate) ? `${r.assessedDate}T12:00:00.000Z` : null;
    const clean = cleanImported({
      source: r.pages ? `PDF page${/[-–,]/.test(r.pages) ? "s" : ""} ${r.pages}` : "PDF", number: r.number, title: r.title,
      location: blankish(r.location), description: blankish(r.description), affected,
      hazards: (r.hazards ?? []).map(h => ({ ...h, hazard: blankish(h?.hazard), effects: blankish(h?.effects), controls: blankish(h?.controls), furtherAction: blankish(h?.furtherAction) })),
      assessedName: blankish(r.assessedName), assessedPosition: blankish(r.assessedPosition), assessedAt: date,
    });
    if (clean) ras.push(clean);
  }
  return { ras, note };
}
