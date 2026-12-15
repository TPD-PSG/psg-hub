// The close-down checklist and debrief (14 Dec 2026): the standard steps of closing a show down, some
// ticked from what's in the Hub, plus the checks on lessons and ratings. Pure, so the test runs it.
import type { Line } from "./advancingChecklistCore.ts";

export const CLOSE_DOWN: Line[] = [
  { key: "final_report", label: "Final show report filed", auto: "finalReport" },
  { key: "get_out", label: "Get-out done and venue signed off" },
  { key: "hires_back", label: "Hired kit returned" },
  { key: "company_kit_back", label: "Company kit scanned back (Assets)", auto: "companyKitBack" }, // Assets stage 8
  { key: "deposits", label: "Deposits back" },
  { key: "crew_paid", label: "Final crew pay sent" },
  { key: "invoices_in", label: "All supplier invoices in" },
  { key: "budget", label: "Budget reconciled" },
  { key: "client_invoice", label: "Final invoice to the client sent" },
  { key: "archive", label: "Plans, photos and paperwork in the show folder" },
  { key: "debrief", label: "Debrief meeting held" },
  { key: "lessons", label: "Lessons written up", auto: "lessons" },
  { key: "crew_rated", label: "Crew rated", auto: "crewRated" },
  { key: "suppliers_rated", label: "Suppliers rated", auto: "suppliersRated" },
];

export const LESSON_KINDS = [
  { key: "went_well", label: "Went well" },
  { key: "problem", label: "Problem" },
  { key: "lesson", label: "Lesson for next time" },
  { key: "client", label: "Client feedback" },
] as const;
export const REBOOK = [{ key: "yes", label: "Book again" }, { key: "maybe", label: "Maybe" }, { key: "no", label: "Don't book" }] as const;

export class DebriefError extends Error {}

export function readLesson(b: Record<string, unknown>) {
  const kind = String(b.kind ?? "");
  if (!LESSON_KINDS.some(k => k.key === kind)) throw new DebriefError("Pick what kind of note it is");
  const text = typeof b.text === "string" ? b.text.trim().slice(0, 2000) : "";
  if (!text) throw new DebriefError("Type the lesson");
  const fix = kind === "problem" && typeof b.fix === "string" && b.fix.trim() ? b.fix.trim().slice(0, 2000) : null;
  return { kind, text, fix };
}

export function readRebook(v: unknown): string {
  const r = String(v ?? "");
  if (!REBOOK.some(x => x.key === r)) throw new DebriefError("Say whether you'd book them again");
  return r;
}

/** "Crew rated" ticks once everyone on the show has a rating from someone; "Suppliers rated" once any supplier has. */
export function autoTicks(a: { finalReport: boolean; lessons: number; crewOnShow: number[]; crewRated: number[]; suppliersRated: number; companyKitOut?: number; companyKitSent?: number }) {
  const rated = new Set(a.crewRated);
  return {
    finalReport: a.finalReport, lessons: a.lessons > 0,
    crewRated: a.crewOnShow.length > 0 && a.crewOnShow.every(id => rated.has(id)),
    suppliersRated: a.suppliersRated > 0,
    // Assets stage 8: ticks once everything sent out to the show has been scanned back
    companyKitBack: (a.companyKitSent ?? 0) > 0 && (a.companyKitOut ?? 0) === 0,
  };
}
