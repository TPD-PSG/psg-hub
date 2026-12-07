// Set storage (27 Nov 2026): built pieces and where they've been put, per company space. Nothing
// is charged. Each move is logged (in, moved, out, back) so a piece's whereabouts can be traced.
import { prisma } from "@/lib/prisma";
import { PROJECT_LOGO_SELECT, projectLogoUrl } from "@/lib/projectLogo";

export const PIECE_INCLUDE = {
  job: { select: { id: true, number: true, title: true, client: { select: { name: true } } } },
  location: { select: { id: true, name: true } },
  moves: { orderBy: { createdAt: "desc" as const }, take: 10, select: { id: true, kind: true, location: true, note: true, byName: true, createdAt: true } },
};

const LIST_INCLUDE = { ...PIECE_INCLUDE, job: { select: { ...PIECE_INCLUDE.job.select, files: PROJECT_LOGO_SELECT.files, forProduction: PROJECT_LOGO_SELECT.forProduction } } };

export async function storageFor(entityId: number, jobId?: number) {
  const [locations, pieces] = await Promise.all([
    prisma.storageLocation.findMany({ where: { entityId }, orderBy: [{ archived: "asc" }, { name: "asc" }], include: { _count: { select: { pieces: { where: { outAt: null } } } } } }),
    prisma.storedPiece.findMany({ where: { entityId, ...(jobId ? { jobId } : {}) }, include: LIST_INCLUDE, orderBy: [{ outAt: { sort: "asc", nulls: "first" } }, { storedAt: "desc" }] }),
  ]);
  // Each piece's build carries its project logo (for the QR labels)
  const list = pieces.map(p => ({ ...p, job: p.job && { id: p.job.id, number: p.job.number, title: p.job.title, client: p.job.client, logoUrl: projectLogoUrl(p.job) } }));
  return { locations: locations.map(({ _count, ...l }) => ({ ...l, inStore: _count.pieces })), pieces: list };
}

export const nameOf = async (userId: number) => (await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name ?? null;

/** A location of this space that's still in use, or an error. null = no location yet. */
export async function locationIn(entityId: number, raw: unknown): Promise<{ id: number | null; name: string | null } | { error: string }> {
  if (raw === "" || raw == null) return { id: null, name: null };
  const l = await prisma.storageLocation.findFirst({ where: { id: Number(raw) || 0, entityId }, select: { id: true, name: true, archived: true } });
  if (!l) return { error: "Pick one of this workshop's locations" };
  if (l.archived) return { error: `${l.name} is no longer used` };
  return { id: l.id, name: l.name };
}
