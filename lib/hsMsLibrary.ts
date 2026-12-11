// Group H&S (11 Dec 2026): the library of method statements. Written once by admins and PSG's H&S leads
// (or saved from a show's method statement), then ticked and copied into a show's pack, where the copy
// is changed for the show and signed off there. Since 11 Dec the library copy has its own sign-off
// (written → countersigned by a director, review in 12 months); signed and in date, it goes into shows signed.
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { psgHsCompany, resetPackSignoff } from "@/lib/hsShow";
import { msLibStatus, msLibraryProblems, readSteps } from "@/lib/hsShowCore";
import { reviewFrom } from "@/lib/hsRaCore";

/** Admins and PSG's H&S leads change the library (the same people as the RA library). */
export async function canEditMsLibrary(userId: number, role: string) {
  const company = await psgHsCompany();
  return !!company && canEdit(await hsAccess(userId, role), company.id);
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function msLibraryList() {
  const rows = await prisma.hsMsLibrary.findMany({ where: { archived: false }, orderBy: { title: "asc" }, select: { id: true, title: true, summary: true, phases: true, steps: true, updatedAt: true, writtenAt: true, counterAt: true, reviewDue: true } });
  return rows.map(r => ({ id: r.id, title: r.title, summary: r.summary, phases: r.phases, steps: readSteps(r.steps).length, updatedAt: r.updatedAt.toISOString(), status: msLibStatus(r) }));
}
export type MsLibraryRow = Awaited<ReturnType<typeof msLibraryList>>[number];

export async function msLibraryDetail(id: number, userId: number, role: string) {
  const m = await prisma.hsMsLibrary.findUnique({ where: { id } });
  if (!m || m.archived) return null;
  const [edit, used, me] = await Promise.all([
    canEditMsLibrary(userId, role),
    prisma.hsMethodStatement.count({ where: { fromLibraryId: id } }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true } }),
  ]);
  const steps = readSteps(m.steps);
  const { counterSignature, ...rest } = m;
  return {
    ms: { ...rest, steps, createdAt: m.createdAt.toISOString(), updatedAt: m.updatedAt.toISOString(), status: msLibStatus(m), signedWithSignature: !!counterSignature },
    problems: msLibraryProblems({ title: m.title, steps, ppe: m.ppe }),
    used, me: { id: userId, edit, admin: me?.role === "admin" },
  };
}
export type MsLibraryDetail = NonNullable<Awaited<ReturnType<typeof msLibraryDetail>>>;

/** The fields from the page (or a show's method statement), tidied. */
export function msLibraryFields(b: Record<string, unknown>) {
  return {
    title: text(b.title, 160), summary: text(b.summary, 300), phases: text(b.phases, 120), steps: JSON.stringify(readSteps(b.steps)),
    ppe: text(b.ppe, 500), equipment: text(b.equipment, 500), tickets: text(b.tickets, 500),
  };
}

/** The library's sign-off steps: written (an admin or H&S lead, once it's complete) → countersigned by a
 *  director (with a signature), which sets the review for 12 months on. */
export async function signMsLibrary(id: number, me: { userId: number; role: string; name: string }, b: Record<string, unknown>) {
  const m = await prisma.hsMsLibrary.findUnique({ where: { id } });
  if (!m || m.archived) return { error: "Not found", status: 404 } as const;
  if (b.step === "written") {
    if (!await canEditMsLibrary(me.userId, me.role)) return { error: "Only admins and the H&S leads mark library method statements written", status: 403 } as const;
    if (m.writtenAt) return { error: "It's already marked written", status: 409 } as const;
    const p = msLibraryProblems({ title: m.title, steps: readSteps(m.steps), ppe: m.ppe });
    if (p.length) return { error: p[0], status: 400 } as const;
    await prisma.hsMsLibrary.update({ where: { id }, data: { writtenById: me.userId, writtenName: me.name || null, writtenAt: new Date() } });
    return { ok: true } as const;
  }
  if (b.step === "countersign") {
    if (me.role !== "admin") return { error: "Only a director (an admin) countersigns", status: 403 } as const;
    if (!m.writtenAt || m.counterAt) return { error: m.counterAt ? "It's already countersigned" : "It's marked written first", status: 409 } as const;
    if (typeof b.signature !== "string" || !b.signature.startsWith("data:image/png;base64,") || b.signature.length > 400_000) return { error: "Sign it first", status: 400 } as const;
    const now = new Date();
    await prisma.hsMsLibrary.update({ where: { id }, data: { counterById: me.userId, counterName: me.name || null, counterSignature: b.signature, counterAt: now, reviewDue: reviewFrom(now) } });
    return { ok: true } as const;
  }
  return { error: "Unknown step", status: 400 } as const;
}
/** Saving a change takes the library sign-off off (it's signed as it stands). */
export const MS_LIB_SIGNOFF_OFF = { writtenById: null, writtenName: null, writtenAt: null, counterById: null, counterName: null, counterSignature: null, counterAt: null, reviewDue: null };

/** Copy library method statements into a show's pack, numbered on from its last (MS 3, MS 4…). One signed
 *  and in date in the library goes in signed (its sign-off carried over); the rest go in as drafts to change
 *  for the show. Either way it's linked to the show's RAs there. */
export async function copyMsFromLibrary(packId: number, libraryIds: number[], userId: number) {
  const libs = await prisma.hsMsLibrary.findMany({ where: { id: { in: [...new Set(libraryIds)].slice(0, 60) }, archived: false } });
  const order = new Map(libraryIds.map((id, i) => [id, i]));
  libs.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const ids: number[] = [];
  for (const l of libs) {
    const top = await prisma.hsMethodStatement.aggregate({ where: { packId }, _max: { number: true } });
    const signed = msLibStatus(l) === "signed"
      ? { writtenById: l.writtenById, writtenName: l.writtenName, writtenAt: l.writtenAt, reviewedById: l.writtenById, reviewedName: l.writtenName, reviewedAt: l.writtenAt,
          counterById: l.counterById, counterName: l.counterName, counterSignature: l.counterSignature, counterAt: l.counterAt }
      : {};
    const ms = await prisma.hsMethodStatement.create({ data: {
      packId, number: (top._max.number ?? 0) + 1, title: l.title, summary: l.summary, steps: l.steps, ppe: l.ppe, equipment: l.equipment, tickets: l.tickets,
      fromLibraryId: l.id, createdById: userId, ...signed,
    } });
    ids.push(ms.id);
  }
  if (ids.length) await resetPackSignoff(packId);
  return ids;
}
