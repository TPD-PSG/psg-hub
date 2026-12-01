// Piece work on the Build and Scenic stages (TWS stage rework step 4, 1 Dec 2026). Pure rules, so
// the tests can load them. The Build stage splits each piece into Carpentry, Fabrication and Prop
// Making; each has a checklist and is marked complete once it's ticked off and nothing's left open.
// The Scenic stage has one piece of work per piece: progress notes, then Submit for internal checks
// (a photo, and a to-do for the PM); only the PM marks it complete.

export const BUILD_DEPARTMENTS = ["carpentry", "fabrication", "props"] as const;
export const SCENIC_DEPARTMENT = "scenic";
export type WorkStage = "build" | "scenic";
export const departmentsFor = (stage: WorkStage): readonly string[] => (stage === "build" ? BUILD_DEPARTMENTS : [SCENIC_DEPARTMENT]);
export const stageOfDepartment = (d: string): WorkStage | null => (d === SCENIC_DEPARTMENT ? "scenic" : (BUILD_DEPARTMENTS as readonly string[]).includes(d) ? "build" : null);

export const WORK_STATUS = { todo: "Not started", on: "Under way", checks: "Awaiting checks", done: "Complete" } as const;

/** The checklist each department's work starts with (it can be changed for each piece). */
export const DEFAULT_CHECKS: Record<string, string[]> = {
  carpentry: ["Built to the drawing", "Dimensions checked", "Joints and fixings checked", "Edges and corners finished", "Trial fit done"],
  fabrication: ["Cut and welded to the drawing", "Welds cleaned and checked", "Dimensions checked", "Fixing plates and brackets fitted", "Primed or protected"],
  props: ["Made to the reference", "Detail finished", "Fixings fitted", "Checked against the drawing"],
  scenic: [],
};

type W = { department: string; status: string };

/** Can this piece of work be marked complete? Null when it can, or why not. */
export function completeBlock(w: W, checks: { done: boolean }[], openIssues: number, isPm: boolean): string | null {
  if (w.status === "done") return "It's already complete";
  if (openIssues) return `There ${openIssues === 1 ? "is a problem or question" : `are ${openIssues} problems or questions`} still open on it`;
  if (w.department === SCENIC_DEPARTMENT) {
    if (w.status !== "checks") return "Submit it for internal checks first";
    if (!isPm) return "Only the build's project manager can mark the scenic finish complete";
    return null;
  }
  const left = checks.filter(c => !c.done).length;
  return left ? `${left} checklist item${left === 1 ? "" : "s"} still to tick` : null;
}

/** Can the scenic work be submitted for internal checks? */
export function submitBlock(w: W, openIssues: number): string | null {
  if (w.department !== SCENIC_DEPARTMENT) return "Only scenic work is submitted for checks";
  if (w.status === "done") return "It's already complete";
  if (w.status === "checks") return "It's already waiting for checks";
  if (openIssues) return "Sort out the open problems or questions first";
  return null;
}

/** The status after a change to the checklist or notes (it's under way once anything's done). */
export const statusAfterProgress = (status: string, anythingDone: boolean) => (status === "todo" && anythingDone ? "on" : status);

/** Can the Build or Scenic stage be marked complete? Every piece's work complete. */
export function workStageBlock(stage: WorkStage, works: W[]) {
  const mine = works.filter(w => departmentsFor(stage).includes(w.department));
  if (!mine.length) return stage === "build" ? "Add the pieces' carpentry, fabrication or prop making work first" : "Add the pieces' scenic work first";
  const left = mine.filter(w => w.status !== "done").length;
  return left ? `${left} piece${left === 1 ? "'s work isn't" : "s' work isn't"} complete yet` : null;
}
