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
/** What stops the production manager marking it written: at least one RA, every RA complete (the RA editor's own checks), and every method statement complete.
 *  With an outside consultant (consultantFiles not null) their uploaded RAMS stand in for the RAs: at least one file, and any RAs added in the Hub still complete. */
export function writeProblems(ras: PackRa[], bands: Bands = DEFAULT_BANDS, methods: { number: number; title: string; steps: MsStep[]; raIds: number[]; ppe: string | null; counterAt?: Date | string | null }[] = [], consultantFiles: number | null = null): string[] {
  const live = ras.filter(r => r.status !== "archived");
  if (consultantFiles != null && consultantFiles < 1) return ["Upload the consultant's RAMS"];
  if (consultantFiles == null && !live.length) return ["Add at least one risk assessment"];
  const out: string[] = [];
  // Method statements must be complete too (their own sign-off runs alongside)
  // (one already countersigned, e.g. copied signed from the library, is covered by its own sign-off)
  for (const m of methods) { if (m.counterAt) continue; const p = msProblems(m); if (p.length) out.push(`MS ${m.number} ${m.title}: ${p[0]}`); }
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

// ── Part 2: venues, sending, and read and sign (board 10) ──
export type VenueRams = "not_asked" | "asked" | "received";
export const VENUE_RAMS_LABEL: Record<VenueRams, string> = { not_asked: "Not asked", asked: "Asked", received: "Received" };
/** Where a venue's own RAMS are up to. */
export const venueRams = (v: { askedAt: Date | string | null; receivedAt: Date | string | null }): VenueRams => (v.receivedAt ? "received" : v.askedAt ? "asked" : "not_asked");

export type VenueSent = "not_sent" | "sent" | "resend";
/** Whether the pack has gone to the venue: sent, or the pack has changed since it went (it's been signed off
 *  again, or is waiting to be): send it again. */
export function venueSent(v: { sentAt: Date | string | null; sentCounterAt: Date | string | null }, packCounterAt: Date | string | null): VenueSent {
  if (!v.sentAt) return "not_sent";
  if (!packCounterAt || !v.sentCounterAt || +new Date(v.sentCounterAt) !== +new Date(packCounterAt)) return "resend";
  return "sent";
}
/** What stops the pack going to a venue. It must be countersigned; the venue's plan not being signed is a warning, not a stop. */
export function sendProblems(pack: PackSignoff): string[] {
  return packStatus(pack) === "signed" ? [] : ["The pack is sent once a director has countersigned it"];
}
export function sendWarnings(cpp: { status: string } | null): string[] {
  if (!cpp) return ["There's no Construction Phase Plan for this venue yet"];
  return cpp.status === "signed" ? [] : ["This venue's Construction Phase Plan isn't signed yet"];
}

export type ReaderCandidate = { userId: number | null; crewId: number | null; name: string; role: string | null };
/** The people to add to a pack's read list: crew booked on the show and the show's team, less anyone already on it (by login or crew record). */
export function readersToAdd(existing: { userId: number | null; crewId: number | null }[], candidates: ReaderCandidate[]): ReaderCandidate[] {
  const users = new Set(existing.map(e => e.userId).filter((x): x is number => x != null));
  const crews = new Set(existing.map(e => e.crewId).filter((x): x is number => x != null));
  const out: ReaderCandidate[] = [];
  for (const c of candidates) {
    if ((c.userId != null && users.has(c.userId)) || (c.crewId != null && crews.has(c.crewId))) continue;
    if (c.userId != null) users.add(c.userId);
    if (c.crewId != null) crews.add(c.crewId);
    out.push(c);
  }
  return out;
}

/** A file someone may upload as RAMS: PDF, Word or a picture, up to 15 MB. */
export const RAMS_TYPES: Record<string, string> = { "application/pdf": "PDF", "application/msword": "Word", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word", "image/jpeg": "picture", "image/png": "picture" };
export const RAMS_MAX = 15 * 1024 * 1024;
export function ramsFileProblem(f: { type: string; size: number }): string | null {
  if (!RAMS_TYPES[f.type]) return "Upload a PDF, Word file or a photo";
  if (f.size > RAMS_MAX) return "That file is over 15 MB";
  if (f.size === 0) return "That file is empty";
  return null;
}

/** A library RA that's signed off (countersigned), not past its review date and not reopened by an
 *  incident goes into a show already signed, as it stands; anything else goes in as a draft (11 Dec). */
export function libraryInDate(ra: { status: string; counterAt: Date | string | null; reviewDue: Date | string | null; reviewReason?: string | null }, now = new Date()) {
  return ra.status === "current" && !!ra.counterAt && !ra.reviewReason && (!ra.reviewDue || new Date(ra.reviewDue) >= now);
}

// ── Library method statements' own sign-off (11 Dec) ──
export type MsLibStatus = "draft" | "countersign" | "signed" | "review_due";
export const MS_LIB_STATUS_LABEL: Record<MsLibStatus, string> = { draft: "Draft", countersign: "To countersign", signed: "Signed", review_due: "Review due" };
export function msLibStatus(m: { writtenAt: Date | string | null; counterAt: Date | string | null; reviewDue: Date | string | null }, now = new Date()): MsLibStatus {
  if (!m.writtenAt) return "draft";
  if (!m.counterAt) return "countersign";
  return m.reviewDue && new Date(m.reviewDue) < now ? "review_due" : "signed";
}
/** What stops a library method statement being marked written (no RAs to link: that's done in the show). */
export const msLibraryProblems = (m: { title: string; steps: MsStep[]; ppe: string | null }) => msProblems({ ...m, raIds: [0] });
