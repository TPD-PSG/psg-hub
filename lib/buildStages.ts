// TWS build stages (reworked 1 Dec 2026 from the workshop director's feedback; first set 25 Nov).
// Quote and Confirmation come first, one after the other. Once confirmed, the stages marked
// "together" (Technical Design to Packaged, plus Final Approval) can be started and run side by
// side; each is closed with Mark as complete. Finished needs all of those complete, and Delivery
// follows Finished. Each build keeps one row per stage it has started (JobStage); Job.stage is the
// headline: the furthest stage along that's still open (for boards, lists and filters).
export const BUILD_STAGES = [
  { key: "quote", label: "Quote", together: false },
  { key: "confirmation", label: "Confirmation", together: false },
  { key: "technical_design", label: "Technical Design", together: true },
  { key: "staffing", label: "Staffing", together: true },
  { key: "sampling", label: "Scenic Sampling", together: true },
  { key: "build", label: "Build", together: true },
  { key: "scenic", label: "Scenic", together: true },
  { key: "final_approval", label: "Final Approval", together: true },
  { key: "packaged", label: "Packaged", together: true },
  { key: "finished", label: "Finished", together: false },
  { key: "delivery", label: "Delivery", together: false },
] as const;
export type BuildStage = (typeof BUILD_STAGES)[number]["key"];

/** Stage names from before the rework, still found on older builds and in old links */
const LEGACY: Record<string, BuildStage> = { finish: "scenic" };
export const normStage = (s: unknown): BuildStage | null => (typeof s !== "string" ? null : BUILD_STAGES.some(x => x.key === s) ? (s as BuildStage) : LEGACY[s] ?? null);

export const isBuildStage = (s: unknown): s is BuildStage => normStage(s) !== null;
export const buildStageLabel = (s: string | null | undefined) => BUILD_STAGES.find(x => x.key === normStage(s))?.label ?? "No stage";
export const stageIndex = (s: string | null | undefined) => BUILD_STAGES.findIndex(x => x.key === normStage(s));
/** Jobs that go through build stages: workshop work, or anything already given a stage. */
export const usesBuildStages = (j: { jobType: string; stage?: string | null }) => j.jobType === "workshop" || !!j.stage;
/** A colour per stage, for chips and board columns (works on the dark Hub background). */
export const STAGE_COLOR: Record<string, string> = {
  quote: "#94a3b8", confirmation: "#60a5fa", technical_design: "#a78bfa", staffing: "#f472b6", sampling: "#fb923c", build: "#f59e0b",
  scenic: "#2dd4bf", finish: "#2dd4bf", final_approval: "#facc15", packaged: "#38bdf8", finished: "#4ade80", delivery: "#34d399",
};

// ── Several stages at once ───────────────────────────────────────────────────────────────────
export type StageState = { stage: string; status: "open" | "done" };
/** The stages that run side by side once a build is confirmed */
export const TOGETHER = BUILD_STAGES.filter(s => s.together).map(s => s.key) as BuildStage[];
const at = (states: StageState[], s: BuildStage) => states.find(x => x.stage === s)?.status ?? null;

/** Can this stage be started now? Null when it can, or why not. */
export function startBlock(stage: BuildStage, states: StageState[]): string | null {
  const st = at(states, stage);
  if (st === "open") return "It's already under way";
  if (st === "done") return "It's complete: reopen it instead";
  if (stage === "quote") return null;
  if (stage === "confirmation") return null; // a quote can be accepted at any point
  if (at(states, "confirmation") !== "done") return "Confirm the build first";
  if (stage === "finished") {
    const left = TOGETHER.filter(s => at(states, s) !== "done");
    return left.length ? `Complete ${left.map(s => buildStageLabel(s)).join(", ")} first` : null;
  }
  if (stage === "delivery") return at(states, "finished") === "done" ? null : "Mark the build as finished first";
  return null;
}

/** The headline stage: the furthest one along that's open, else the furthest done. */
export function headline(states: StageState[]): BuildStage | null {
  for (const want of ["open", "done"] as const) {
    for (let i = BUILD_STAGES.length - 1; i >= 0; i--) if (states.some(x => normStage(x.stage) === BUILD_STAGES[i].key && x.status === want)) return BUILD_STAGES[i].key;
  }
  return null;
}

/** An older build's single stage as rows: everything before it done, it open. */
export function statesFromLegacy(stage: string | null | undefined): StageState[] {
  const i = stageIndex(stage);
  if (i < 0) return [];
  return BUILD_STAGES.slice(0, i + 1).map((s, n) => ({ stage: s.key, status: n < i ? "done" : "open" }));
}

/**
 * Moving a build "to" a stage the old way (board arrows, the Hub's build panel, an accepted quote):
 * everything before it is done, it is open, and nothing after it is started.
 */
export function moveTo(stage: BuildStage): StageState[] {
  return statesFromLegacy(stage);
}

/** The stages a build is in right now (its rows, or its single stage if it predates the rework). */
export function openStagesOf(j: { stage: string | null; stageRows?: { stage: string; status: string }[] }): BuildStage[] {
  const rows = j.stageRows?.length ? j.stageRows : statesFromLegacy(j.stage);
  return BUILD_STAGES.filter(s => rows.some(r => normStage(r.stage) === s.key && r.status === "open")).map(s => s.key);
}
