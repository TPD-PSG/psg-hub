// Group H&S import (11 Dec 2026): save checked, imported risk assessments to one of three places:
// - the company's register (a ref from the file's number when it's free; signed on paper by the
//   assessor → in force, waiting for a countersign in the Hub; otherwise a draft),
// - a show's H&S pack, in the phase picked for each (drafts; the pack's sign-off comes off),
// - the library of show risk assessments (drafts to review before shows copy them).
// One already there (same ref in the register, same title in the pack or library) is left alone.
import { prisma } from "./prisma";
import { nextRef, reviewFrom } from "./hsRaCore";
import { nextLibraryRef, nextShowRef, phaseOf, type PhaseKey } from "./hsShowCore";
import { refFromNumber, type ImportedRa } from "./hsRaImportCore";
import { resetPackSignoff } from "./hsShow";

export type SaveResult = { source: string; title: string; ok: boolean; id?: number; ref?: string; note: string };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function hazardsData(ra: ImportedRa) {
  return ra.hazards.map((h, i) => ({
    sortOrder: i + 1, hazard: h.hazard || ra.title, effects: h.effects, likelihood: h.likelihood ?? 0, severity: h.severity ?? 0,
    controls: h.controls, furtherAction: h.furtherAction, revisedLikelihood: h.revisedLikelihood, revisedSeverity: h.revisedSeverity,
  }));
}
const base = (ra: ImportedRa, fileName: string, userId: number) => ({
  title: ra.title, location: ra.location, description: ra.description, affected: JSON.stringify(ra.affected),
  createdById: userId, importedFrom: `${fileName}${ra.source ? ` › ${ra.source}` : ""}`.slice(0, 200),
  hazards: { create: hazardsData(ra) },
});

export async function saveToRegister(company: { id: number; code: string }, ras: ImportedRa[], fileName: string, userId: number): Promise<SaveResult[]> {
  const out: SaveResult[] = [];
  const refs = (await prisma.hsRiskAssessment.findMany({ where: { ref: { startsWith: `${company.code} ` } }, select: { ref: true } })).map(r => r.ref);
  const titles = new Set((await prisma.hsRiskAssessment.findMany({ where: { companyId: company.id, packId: null, library: false, status: { not: "archived" } }, select: { title: true } })).map(r => norm(r.title)));
  for (const ra of ras) {
    const wanted = refFromNumber(company.code, ra.number);
    if (titles.has(norm(ra.title))) { out.push({ source: ra.source, title: ra.title, ok: false, note: "One with this title is already in the register: left as it is" }); continue; }
    const ref = wanted && !refs.includes(wanted) ? wanted : nextRef(company.code, refs);
    const signed = !!(ra.assessedName && ra.assessedAt);
    const made = await prisma.hsRiskAssessment.create({ data: {
      ...base(ra, fileName, userId), companyId: company.id, ref, status: signed ? "current" : "draft",
      assessedName: signed ? ra.assessedName : null, assessedPosition: ra.assessedPosition, assessedAt: signed ? new Date(ra.assessedAt!) : null,
      reviewDue: signed ? reviewFrom(new Date(ra.assessedAt!)) : null,
    } });
    refs.push(ref); titles.add(norm(ra.title));
    out.push({ source: ra.source, title: ra.title, ok: true, id: made.id, ref, note: signed ? `In force (signed by ${ra.assessedName} in the file); countersign it in the Hub` : "Added as a draft" });
  }
  return out;
}

export async function saveToPack(pack: { id: number; companyId: number }, ras: { ra: ImportedRa; phase: PhaseKey }[], fileName: string, userId: number): Promise<SaveResult[]> {
  const out: SaveResult[] = [];
  const refs = (await prisma.hsRiskAssessment.findMany({ where: { ref: { startsWith: `SP${pack.id} ` } }, select: { ref: true } })).map(r => r.ref);
  const titles = new Set((await prisma.hsRiskAssessment.findMany({ where: { packId: pack.id, status: { not: "archived" } }, select: { title: true } })).map(r => norm(r.title)));
  for (const { ra, phase } of ras) {
    if (titles.has(norm(ra.title))) { out.push({ source: ra.source, title: ra.title, ok: false, note: "Already in this pack: left as it is" }); continue; }
    const ref = nextShowRef(pack.id, phase, refs);
    const made = await prisma.hsRiskAssessment.create({ data: { ...base(ra, fileName, userId), companyId: pack.companyId, packId: pack.id, phase, ref, status: "draft" } });
    refs.push(ref); titles.add(norm(ra.title));
    out.push({ source: ra.source, title: ra.title, ok: true, id: made.id, ref, note: `Added to ${phaseOf(phase)!.label}` });
  }
  if (out.some(r => r.ok)) await resetPackSignoff(pack.id);
  return out;
}

export async function saveToLibrary(companyId: number, ras: { ra: ImportedRa; phase: PhaseKey }[], fileName: string, userId: number): Promise<SaveResult[]> {
  const out: SaveResult[] = [];
  const refs = (await prisma.hsRiskAssessment.findMany({ where: { ref: { startsWith: "LIB " } }, select: { ref: true } })).map(r => r.ref);
  const titles = new Set((await prisma.hsRiskAssessment.findMany({ where: { library: true, status: { not: "archived" } }, select: { title: true } })).map(r => norm(r.title)));
  for (const { ra, phase } of ras) {
    if (titles.has(norm(ra.title))) { out.push({ source: ra.source, title: ra.title, ok: false, note: "Already in the library: left as it is" }); continue; }
    const ref = nextLibraryRef(refs);
    const made = await prisma.hsRiskAssessment.create({ data: { ...base(ra, fileName, userId), companyId, library: true, libraryPhases: phaseOf(phase)!.label, ref, status: "draft" } });
    refs.push(ref); titles.add(norm(ra.title));
    out.push({ source: ra.source, title: ra.title, ok: true, id: made.id, ref, note: "Added to the library as a draft" });
  }
  return out;
}
