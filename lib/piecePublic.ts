// A scenery label's no-login page (10 Dec 2026): anyone who scans a piece's label sees the piece, its
// build and assembly drawings and its safety certificates (rigging, fire safety), without signing in.
// The link carries a random token per piece, never a guessable id; references stay private.
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";

import { PUBLIC_KINDS, validToken, type PieceFileKind } from "@/lib/piecePublicCore";
export * from "@/lib/piecePublicCore";

/** Each piece's token, made the first time its label is printed (kept after that, so printed labels keep working). */
export async function pieceTokens(partIds: number[]) {
  const rows = await prisma.buildPart.findMany({ where: { id: { in: partIds } }, select: { id: true, publicToken: true } });
  const out = new Map<number, string>();
  for (const r of rows) {
    let t = r.publicToken;
    if (!t) {
      t = randomBytes(16).toString("base64url");
      const set = await prisma.buildPart.updateMany({ where: { id: r.id, publicToken: null }, data: { publicToken: t } });
      if (!set.count) t = (await prisma.buildPart.findUnique({ where: { id: r.id }, select: { publicToken: true } }))?.publicToken ?? null;
    }
    if (t) out.set(r.id, t);
  }
  return out;
}

/** Everything the no-login page shows for a piece, or null if the token matches nothing. */
export async function piecePublicView(token: string) {
  if (!validToken(token)) return null;
  const p = await prisma.buildPart.findUnique({
    where: { publicToken: token },
    select: {
      id: true, label: true, jobId: true,
      job: { select: { title: true, status: true, entityId: true, pmUser: { select: { name: true, email: true, deactivatedAt: true } }, entity: { select: { name: true, slug: true, logoMime: true, color: true, phone: true } }, production: { select: { name: true } } } },
      pkg: { select: { itemNumber: true, weightKg: true, weightNote: true, loadingPosition: true, trailer: true } },
      pieceFiles: { where: { kind: { in: PUBLIC_KINDS } }, select: { id: true, kind: true, name: true, mime: true, expiresAt: true, createdAt: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!p || p.job.status === "cancelled") return null;
  const certs = await prisma.frCertificate.findMany({ where: { jobId: p.jobId }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, standard: true, expiresAt: true, file: { select: { name: true } } } });
  // Who to contact: the build's project manager (their work phone from the workshop's staff list, if it
  // has one), else the workshop's own number
  const pmU = p.job.pmUser && !p.job.pmUser.deactivatedAt ? p.job.pmUser : null;
  const pmProfile = pmU?.email && p.job.entityId ? await prisma.staffProfile.findFirst({ where: { entityId: p.job.entityId, email: { equals: pmU.email } }, select: { phone: true } }) : null;
  const contact = pmU ? { role: "Project manager", name: pmU.name, email: pmU.email, phone: pmProfile?.phone?.trim() || p.job.entity?.phone?.trim() || null }
    : p.job.entity?.phone?.trim() ? { role: "Workshop", name: p.job.entity.name, email: null, phone: p.job.entity.phone.trim() } : null;
  const now = Date.now();
  const base = `/api/piece-public/${token}`;
  return {
    piece: p.label, partId: p.id, jobId: p.jobId, build: p.job.title, show: p.job.production?.name ?? null,
    workshop: { name: p.job.entity?.name ?? null, slug: p.job.entity?.slug ?? null, hasLogo: !!p.job.entity?.logoMime, color: /^#[0-9a-fA-F]{6}$/.test(p.job.entity?.color ?? "") ? p.job.entity!.color! : null },
    pkg: p.pkg, contact,
    files: p.pieceFiles.map(f => ({ ...f, mime: f.mime, kind: f.kind as PieceFileKind, url: `${base}/files/${f.id}`, expired: !!f.expiresAt && f.expiresAt.getTime() < now })),
    buildCerts: certs.map(c => ({ id: c.id, title: c.title, standard: c.standard, expiresAt: c.expiresAt, url: `${base}/certs/${c.id}`, expired: !!c.expiresAt && c.expiresAt.getTime() < now })),
  };
}
