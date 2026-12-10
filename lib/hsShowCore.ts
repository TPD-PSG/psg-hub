// Group H&S stage 7 (11 Dec 2026): show RAMS and CDM Construction Phase Plans, the plain rules (safe for
// the browser and the tests). A show's H&S pack holds risk assessments by phase; sign-off runs: the
// production manager writes it → PSG's competent person reviews it → a director countersigns it → the
// company and crew read and sign. Anything still High after controls needs a director to agree the
// extra actions before the pack can be countersigned.
import { nextRef, signOffProblems, stillHigh, type RaForChecks } from "./hsRaCore.ts";
import { DEFAULT_BANDS, type Bands } from "./hsCore.ts";

export const PHASES = [
  { key: "get_in", no: 1, label: "Get-in and fit-up", note: "CDM construction" },
  { key: "rehearsals", no: 2, label: "Rehearsals", note: null },
  { key: "tech", no: 3, label: "Technical rehearsals", note: null },
  { key: "performances", no: 4, label: "Performances", note: null },
  { key: "get_out", no: 5, label: "Get-out", note: "CDM construction" },
  { key: "touring", no: 6, label: "Touring and transport", note: "Night Run, hotels, driving hours" },
] as const;
export type PhaseKey = (typeof PHASES)[number]["key"];
export const phaseOf = (k: string | null | undefined) => PHASES.find(p => p.key === k) ?? null;
export const isPhase = (k: unknown): k is PhaseKey => typeof k === "string" && PHASES.some(p => p.key === k);

/** A show RA's ref: the pack, the phase number, then a running number ("SP3 1.02"). */
export function nextShowRef(packId: number, phase: PhaseKey, refs: string[]): string {
  const no = phaseOf(phase)!.no;
  const re = new RegExp(`^SP${packId} ${no}\\.(\\d+)$`);
  const top = refs.reduce((m, r) => { const x = re.exec(r); return x ? Math.max(m, Number(x[1])) : m; }, 0);
  return `SP${packId} ${no}.${String(top + 1).padStart(2, "0")}`;
}
/** The library's refs run LIB 01.01, LIB 02.01… */
export const nextLibraryRef = (refs: string[]) => nextRef("LIB", refs);
/** The short ref the method statements quote ("1.2" for SP3 1.02). */
export const shortRef = (ref: string) => { const m = /^SP\d+ (\d+)\.(\d+)$/.exec(ref); return m ? `${m[1]}.${Number(m[2])}` : ref; };

export type PackSignoff = { writtenAt: Date | string | null; reviewedAt: Date | string | null; counterAt: Date | string | null };
export type PackStatus = "draft" | "review" | "countersign" | "signed";
export const PACK_STATUS_LABEL: Record<PackStatus, string> = { draft: "Draft", review: "Being reviewed", countersign: "Waiting for a director", signed: "Signed" };
export function packStatus(p: PackSignoff): PackStatus {
  if (!p.writtenAt) return "draft";
  if (!p.reviewedAt) return "review";
  if (!p.counterAt) return "countersign";
  return "signed";
}

export type PackRa = RaForChecks & { ref: string; status: string };
/** What stops the production manager marking it written: at least one RA, every RA complete (the RA editor's own checks), and every method statement complete. */
export function writeProblems(ras: PackRa[], bands: Bands = DEFAULT_BANDS, methods: { number: number; title: string; steps: MsStep[]; raIds: number[]; ppe: string | null }[] = []): string[] {
  const live = ras.filter(r => r.status !== "archived");
  if (!live.length) return ["Add at least one risk assessment"];
  const out: string[] = [];
  // Method statements must be complete too (their own sign-off runs alongside)
  for (const m of methods) { const p = msProblems(m); if (p.length) out.push(`MS ${m.number} ${m.title}: ${p[0]}`); }
  for (const r of live) {
    if (r.status === "to_write") { out.push(`${r.ref} ${r.title}: still to write`); continue; }
    const p = signOffProblems(r, bands);
    if (p.length) out.push(`${r.ref} ${r.title}: ${p[0].text}${p.length > 1 ? ` (and ${p.length - 1} more)` : ""}`);
  }
  return out;
}
/** The RAs still High after controls: a director must agree their extra actions before countersigning. */
export const highRas = <T extends PackRa>(ras: T[], bands: Bands = DEFAULT_BANDS): T[] => ras.filter(r => r.status !== "archived" && stillHigh(r.hazards, bands));

/** Who may do which step. Writing is the show's team (any staff on the production); reviewing is the
 *  named competent person or an H&S editor; countersigning is a director (an admin). */
export function canStep(step: "written" | "reviewed" | "countersign", who: { userId: number; admin: boolean; hsEditor: boolean }, pack: { competentUserId: number | null }): boolean {
  if (step === "written") return true;
  if (step === "reviewed") return who.hsEditor || (pack.competentUserId != null && pack.competentUserId === who.userId);
  return who.admin;
}

// ── Method statements (board 12) ──
export type MsStep = { title: string; detail: string; who: string };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** The steps, tidied (from the page or the stored JSON). Blank rows are dropped. */
export function readSteps(v: unknown): MsStep[] {
  let arr: unknown = v;
  if (typeof v === "string") { try { arr = JSON.parse(v); } catch { arr = []; } }
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 60).map(s => ({ title: str(s?.title, 160), detail: str(s?.detail, 2000), who: str(s?.who, 160) })).filter(s => s.title || s.detail || s.who);
}
export function readIds(v: unknown): number[] {
  let arr: unknown = v;
  if (typeof v === "string") { try { arr = JSON.parse(v); } catch { arr = []; } }
  return Array.isArray(arr) ? [...new Set(arr.map(Number).filter(n => Number.isInteger(n) && n > 0))] : [];
}
/** What stops a method statement being marked written. */
export function msProblems(ms: { title: string; steps: MsStep[]; raIds: number[]; ppe: string | null }): string[] {
  const out: string[] = [];
  if (!ms.title.trim()) out.push("Give the activity a name");
  if (!ms.steps.length) out.push("Add the steps in order");
  ms.steps.forEach((s, i) => { if (!s.title || !s.who) out.push(`Step ${i + 1}: say what happens and who does it`); });
  if (!ms.raIds.length) out.push("Link the risk assessments it follows");
  if (!ms.ppe?.trim()) out.push("Say what PPE is needed");
  return out;
}
