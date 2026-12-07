// Packaged on the server (TWS stage rework step 5, 1 Dec 2026; packaging lines and "ready" pieces
// 2 Dec). Pieces show once they're complete at every earlier stage. Each piece's packaging, storage,
// load details, label and photo; the build's label settings (production name, second line,
// artwork); and the to-be-loaded list. A piece with a storage location is kept in set storage too,
// so the Storage page shows where it is.
import { prisma } from "@/lib/prisma";
import { packageCompleteBlock, packagedBlock, nextItemNumber, lineText, type PackagingLineIn } from "@/lib/packaging";
import { pieceMissing } from "@/lib/delivery";
import { spaceLogoUrl } from "@/lib/entities";
import { projectLogoUrl } from "@/lib/projectLogo";
import { ensureWork, type Worker } from "@/lib/pieceServer";

/** Each piece's build and scenic work, set up from its quoted labour, so readiness counts it even
 *  before anyone has opened the Build or Scenic page (audit 1 Dec). */
async function ensurePieceWork(jobId: number) {
  await ensureWork(jobId, "build");
  await ensureWork(jobId, "scenic");
}

export { artworkUrl } from "@/lib/projectLogo";

/** The build's label settings: the production name (its own, else the production's, else the build's) and the rest. */
export async function labelSettings(jobId: number) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { id: true, title: true, labelTitle: true, labelSubtitle: true, forProduction: { select: { name: true, logoUrl: true } }, entity: { select: { name: true, slug: true, logoMime: true, updatedAt: true } }, files: { where: { kind: "artwork" }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true } } },
  });
  if (!job) return null;
  return {
    title: job.labelTitle ?? job.forProduction?.name ?? job.title, subtitle: job.labelSubtitle, ownTitle: job.labelTitle, defaultTitle: job.forProduction?.name ?? job.title,
    // The project logo: the build's own, else its production's
    artworkUrl: projectLogoUrl(job), ownLogo: !!job.files[0],
    logoUrl: job.entity ? spaceLogoUrl(job.entity) : null, workshop: job.entity?.name ?? null,
  };
}

const PKG_SELECT = {
  id: true, itemNumber: true, locationId: true, location: { select: { name: true } }, weightKg: true, weightNote: true, loadingPosition: true, trailer: true, loadingAt: true,
  photoId: true, labelPrintedAt: true, completedAt: true, loadedAt: true, storedPieceId: true,
  lines: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] as { sortOrder?: "asc"; id?: "asc" }[], select: { id: true, material: true, quantity: true, unit: true } },
};

// What a piece needs from the earlier stages before it can be packaged
const READY_SELECT = {
  work: { select: { department: true, status: true } }, approval: { select: { status: true } }, samples: { select: { status: true } },
} as const;
type ReadyRow = { work: { department: string; status: string }[]; approval: { status: string } | null; samples: { status: string }[] };
/** What's left on a piece's earlier stages (empty = ready to package). */
export const notReadyFor = (p: ReadyRow) => pieceMissing({ work: p.work, approval: p.approval?.status ?? null, packaged: true, samples: p.samples.map(s => s.status) });

/** The pieces ready to package (complete at every earlier stage), the ones still waiting, and the to-be-loaded list. */
export async function packagesView(w: Worker) {
  const jobId = w.job.id;
  await ensurePieceWork(jobId);
  const [parts, locations, label] = await Promise.all([
    prisma.buildPart.findMany({ where: { jobId }, orderBy: { createdAt: "asc" }, select: { id: true, label: true, pkg: { select: PKG_SELECT }, ...READY_SELECT } }),
    prisma.storageLocation.findMany({ where: { entityId: w.job.entityId, archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    labelSettings(jobId),
  ]);
  const withState = parts.map(p => ({ p, left: notReadyFor(p) }));
  // A piece that's already been started on stays, so nothing entered is hidden
  const pieces = withState.filter(x => !x.left.length || x.p.pkg).map(({ p, left }) => ({
    id: p.id, label: p.label, notReady: left,
    pkg: p.pkg ? { ...p.pkg, location: p.pkg.location?.name ?? null, packed: p.pkg.lines.map(lineText).join(", "), photoUrl: p.pkg.photoId ? `/api/space-photos/${p.pkg.photoId}` : null } : null,
    completeWhy: left.length ? `Finish its earlier stages first (${left.join(", ")})` : packageCompleteBlock(p.pkg ? { ...p.pkg, lines: p.pkg.lines.length } : null),
  }));
  const waiting = withState.filter(x => x.left.length && !x.p.pkg).map(({ p, left }) => ({ id: p.id, label: p.label, left }));
  // Pieces join the to-be-loaded list once they're marked packaged
  const toLoad = pieces.filter(p => p.pkg?.completedAt).sort((a, b) => (a.pkg!.itemNumber ?? 1e9) - (b.pkg!.itemNumber ?? 1e9) || a.label.localeCompare(b.label)).map(p => ({
    partId: p.id, itemNumber: p.pkg!.itemNumber, piece: p.label, packed: p.pkg!.packed, weightKg: p.pkg!.weightKg, location: p.pkg!.location,
    trailer: p.pkg!.trailer, loadingPosition: p.pkg!.loadingPosition, loadingAt: p.pkg!.loadingAt, loadedAt: p.pkg!.loadedAt,
  }));
  return {
    me: { staff: w.staff, pm: w.pm }, label, locations, pieces, waiting, toLoad,
    totalKg: Math.round(toLoad.reduce((t, x) => t + (x.weightKg ?? 0), 0) * 10) / 10,
    stageBlock: packagedBlock(parts.map(p => ({ completedAt: p.pkg?.completedAt ?? null })), parts.length),
  };
}

/** Create or change a piece's packaging; a new one gets the next item number. Keeps set storage in step. */
export async function savePackage(w: Worker, partId: number, data: Record<string, unknown>, locationId: number | null | undefined, lines?: PackagingLineIn[]) {
  await ensurePieceWork(w.job.id);
  const part = await prisma.buildPart.findUnique({ where: { id: partId }, select: { id: true, jobId: true, label: true, pkg: { select: { id: true, storedPieceId: true, locationId: true, completedAt: true } }, ...READY_SELECT } });
  if (!part || part.jobId !== w.job.id) return { error: "Not found", status: 404 };
  if (part.pkg?.completedAt) return { error: "It's marked complete: reopen it to change it", status: 409 };
  const left = notReadyFor(part);
  if (left.length && !part.pkg) return { error: `Finish its earlier stages first (${left.join(", ")})`, status: 409 };
  const fields = { ...data, ...(locationId !== undefined ? { locationId } : {}) };
  let pkg;
  if (part.pkg) pkg = await prisma.piecePackage.update({ where: { id: part.pkg.id }, data: fields, select: { id: true, weightKg: true, locationId: true, storedPieceId: true, location: { select: { name: true } } } });
  else {
    const taken = (await prisma.piecePackage.findMany({ where: { part: { jobId: part.jobId } }, select: { itemNumber: true } })).map(x => x.itemNumber);
    pkg = await prisma.piecePackage.create({ data: { partId, itemNumber: nextItemNumber(taken), ...fields }, select: { id: true, weightKg: true, locationId: true, storedPieceId: true, location: { select: { name: true } } } });
  }
  if (lines) {
    await prisma.packagingLine.deleteMany({ where: { packageId: pkg.id } });
    if (lines.length) await prisma.packagingLine.createMany({ data: lines.map((l, i) => ({ packageId: pkg.id, ...l, sortOrder: i })) });
  }
  // Set storage: the piece goes in when it first has a location; later changes are moves
  const byName = w.name || null;
  if (pkg.locationId && !pkg.storedPieceId) {
    const sp = await prisma.storedPiece.create({ data: { entityId: w.job.entityId, jobId: part.jobId, name: part.label.slice(0, 200), quantity: 1, locationId: pkg.locationId, weightKg: pkg.weightKg, createdById: w.userId, notes: "Packaged on the build's Packaged stage" } });
    await prisma.storedPieceMove.create({ data: { pieceId: sp.id, kind: "in", location: pkg.location?.name ?? null, byName } });
    await prisma.piecePackage.update({ where: { id: pkg.id }, data: { storedPieceId: sp.id } });
  } else if (pkg.storedPieceId) {
    const sp = await prisma.storedPiece.findUnique({ where: { id: pkg.storedPieceId }, select: { id: true, locationId: true, outAt: true } });
    if (sp && !sp.outAt && pkg.locationId !== sp.locationId) {
      // Moved, or its location cleared (then it's in store but not placed: audit 1 Dec)
      await prisma.storedPiece.update({ where: { id: sp.id }, data: { weightKg: pkg.weightKg, locationId: pkg.locationId } });
      await prisma.storedPieceMove.create({ data: { pieceId: sp.id, kind: "move", location: pkg.location?.name ?? null, note: pkg.locationId ? null : "Location cleared on the Packaged stage", byName } });
    } else if (sp && !sp.outAt) {
      await prisma.storedPiece.update({ where: { id: sp.id }, data: { weightKg: pkg.weightKg } });
    }
  }
  return { ok: true as const };
}

/** Why the Packaged stage can't be completed yet, or null. */
export async function packagedCheck(jobId: number) {
  const parts = await prisma.buildPart.findMany({ where: { jobId }, select: { pkg: { select: { completedAt: true } } } });
  return packagedBlock(parts.map(p => ({ completedAt: p.pkg?.completedAt ?? null })), parts.length);
}

/** A piece and its packaging, for the person working on the build. */
export async function partOfBuild(w: Worker, partId: number) {
  await ensurePieceWork(w.job.id);
  const p = Number.isInteger(partId) ? await prisma.buildPart.findUnique({ where: { id: partId }, select: { id: true, jobId: true, label: true, pkg: { select: { id: true, locationId: true, labelPrintedAt: true, photoId: true, completedAt: true, _count: { select: { lines: true } } } }, ...READY_SELECT } }) : null;
  return p && p.jobId === w.job.id ? p : null;
}
