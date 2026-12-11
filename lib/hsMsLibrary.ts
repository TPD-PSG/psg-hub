// Group H&S (11 Dec 2026): the library of method statements. Written once by admins and PSG's H&S leads
// (or saved from a show's method statement), then ticked and copied into a show's pack, where the copy
// is changed for the show and signed off there. The library copy has no sign-off of its own.
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { psgHsCompany, resetPackSignoff } from "@/lib/hsShow";
import { readSteps } from "@/lib/hsShowCore";

/** Admins and PSG's H&S leads change the library (the same people as the RA library). */
export async function canEditMsLibrary(userId: number, role: string) {
  const company = await psgHsCompany();
  return !!company && canEdit(await hsAccess(userId, role), company.id);
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function msLibraryList() {
  const rows = await prisma.hsMsLibrary.findMany({ where: { archived: false }, orderBy: { title: "asc" }, select: { id: true, title: true, summary: true, phases: true, steps: true, updatedAt: true } });
  return rows.map(r => ({ id: r.id, title: r.title, summary: r.summary, phases: r.phases, steps: readSteps(r.steps).length, updatedAt: r.updatedAt.toISOString() }));
}
export type MsLibraryRow = Awaited<ReturnType<typeof msLibraryList>>[number];

export async function msLibraryDetail(id: number, userId: number, role: string) {
  const m = await prisma.hsMsLibrary.findUnique({ where: { id } });
  if (!m || m.archived) return null;
  const [edit, used] = await Promise.all([
    canEditMsLibrary(userId, role),
    prisma.hsMethodStatement.count({ where: { fromLibraryId: id } }),
  ]);
  return { ms: { ...m, steps: readSteps(m.steps), createdAt: m.createdAt.toISOString(), updatedAt: m.updatedAt.toISOString() }, used, me: { edit } };
}
export type MsLibraryDetail = NonNullable<Awaited<ReturnType<typeof msLibraryDetail>>>;

/** The fields from the page (or a show's method statement), tidied. */
export function msLibraryFields(b: Record<string, unknown>) {
  return {
    title: text(b.title, 160), summary: text(b.summary, 300), phases: text(b.phases, 120), steps: JSON.stringify(readSteps(b.steps)),
    ppe: text(b.ppe, 500), equipment: text(b.equipment, 500), tickets: text(b.tickets, 500),
  };
}

/** Copy library method statements into a show's pack, numbered on from its last (MS 3, MS 4…). Each
 *  copy starts as a draft to change for the show; it links to the show's RAs there. */
export async function copyMsFromLibrary(packId: number, libraryIds: number[], userId: number) {
  const libs = await prisma.hsMsLibrary.findMany({ where: { id: { in: [...new Set(libraryIds)].slice(0, 60) }, archived: false } });
  const order = new Map(libraryIds.map((id, i) => [id, i]));
  libs.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const ids: number[] = [];
  for (const l of libs) {
    const top = await prisma.hsMethodStatement.aggregate({ where: { packId }, _max: { number: true } });
    const ms = await prisma.hsMethodStatement.create({ data: {
      packId, number: (top._max.number ?? 0) + 1, title: l.title, summary: l.summary, steps: l.steps, ppe: l.ppe, equipment: l.equipment, tickets: l.tickets,
      fromLibraryId: l.id, createdById: userId,
    } });
    ids.push(ms.id);
  }
  if (ids.length) await resetPackSignoff(packId);
  return ids;
}
