// Assets (build plan, 15 Dec 2026): the register in the database. Any PSG or TWS staff login can
// add and edit (Toby); book value from Sage is shown to Finance and directors (admins) only.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { saveFile, removeFile } from "@/lib/storage";
import { financeLevel } from "@/lib/permissions";
import { icSettings } from "@/lib/intercompany";
import { AssetInputError, changeText, cleanAssetNumber, FILE_KINDS, validAssetNumber, MAX_ASSET_FILES, nextAssetNumbers, parseAsset, type AssetIn, type Company } from "@/lib/assetsCore";

export type AssetViewer = { userId: number | null; name: string | null; role: string; seeValue: boolean; isDirector: boolean };

/** Any staff login (admin or member); clients, crew and freelancers are turned away. */
export async function assetViewer(): Promise<AssetViewer | { error: NextResponse }> {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Sign in first" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string; permissions?: string | null; name?: string | null };
  const role = u.role ?? "member";
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "Assets are for PSG and TWS staff" }, { status: 403 }) };
  return { userId: Number(u.id) || null, name: u.name ?? null, role, seeValue: role === "admin" || financeLevel(role, u.permissions) != null, isDirector: role === "admin" };
}

export const inputError = (e: unknown) => {
  if (e instanceof AssetInputError) return NextResponse.json({ error: e.message }, { status: 400 });
  throw e;
};

/** The companies an asset can belong to: PSG and TWS (from Inter-company settings), or every company if those aren't set. */
export async function assetCompanies(): Promise<(Company & { slug: string | null; isTws: boolean })[]> {
  const s = await icSettings().catch(() => null);
  const ids = [s?.psgEntityId, s?.twsEntityId].filter((x): x is number => !!x);
  const rows = await prisma.entity.findMany({
    where: ids.length ? { id: { in: ids } } : { archived: false },
    select: { id: true, name: true, shortName: true, slug: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map(r => ({ id: r.id, name: r.name, shortName: r.shortName, slug: r.slug, isTws: r.id === s?.twsEntityId || /workshop stoke/i.test(r.name) }));
}

export const ASSET_SELECT = {
  id: true, number: true, entityId: true, type: true, name: true, make: true, model: true, serial: true, supplierId: true, supplierName: true,
  boughtAt: true, cost: true, warrantyEnd: true, sageRef: true, bookValue: true, bookValueAt: true, replacementValue: true, location: true,
  status: true, nightRunRef: true, notes: true, createdAt: true, updatedAt: true, machineId: true,
  entity: { select: { id: true, name: true, shortName: true } },
  supplier: { select: { id: true, name: true } },
  files: { select: { id: true, kind: true, name: true, mime: true, createdAt: true }, orderBy: { id: "asc" as const } },
  // Stage 3: who has it now
  issues: { where: { returnedAt: null }, take: 1, orderBy: { id: "desc" as const }, select: { id: true, userId: true, personName: true, issuedAt: true, signedAt: true, dueBack: true, cage: true } },
  setAsides: { select: { id: true, personName: true, startDate: true } }, // stage 4: kept for a new starter
  outs: { where: { backAt: null }, take: 1, select: { id: true, site: true, dueBack: true, outAt: true, production: { select: { id: true, name: true } } } }, // stage 8: out on a show
} as const;

/** Book value is for Finance and directors only. */
export function forViewer<T extends { bookValue?: number | null; bookValueAt?: Date | null }>(a: T, v: AssetViewer): T {
  return v.seeValue ? a : { ...a, bookValue: null, bookValueAt: null };
}

/** Numbers already used by an asset or a kit label, so a new one never clashes with either. */
async function takenNumbers() {
  const [a, k] = await Promise.all([
    prisma.asset.findMany({ select: { number: true } }),
    prisma.rentalUnit.findMany({ where: { barcode: { startsWith: "A-" } }, select: { barcode: true } }),
  ]);
  return [...a.map(x => x.number), ...k.map(x => x.barcode)];
}
export async function numberFree(n: string, exceptId?: number) {
  const [a, k] = await Promise.all([
    prisma.asset.findFirst({ where: { number: n, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } }),
    prisma.rentalUnit.findFirst({ where: { barcode: n }, select: { id: true } }),
  ]);
  return !a && !k;
}

export async function logEvent(assetId: number, kind: string, text: string, v: { userId: number | null; name: string | null }, at?: Date) {
  await prisma.assetEvent.create({ data: { assetId, kind, text: text.slice(0, 1000), userId: v.userId, userName: v.name, ...(at ? { at } : {}) } });
}

async function checkCompany(entityId: number | undefined) {
  if (entityId === undefined) return;
  const ok = (await assetCompanies()).some(c => c.id === entityId);
  if (!ok) throw new AssetInputError("Assets belong to Production Solutions Group or The Workshop Stoke");
}
async function checkSupplier(data: Partial<AssetIn>) {
  if (!data.supplierId) return;
  const s = await prisma.supplier.findUnique({ where: { id: data.supplierId }, select: { name: true } });
  if (!s) throw new AssetInputError("That supplier isn't on the register");
  data.supplierName = s.name;
}

/** A new asset. Its number is the next from A-1628 unless an old tag is kept (`number`). */
export async function createAsset(body: Record<string, unknown>, v: AssetViewer, opts: { number?: string | null; event?: string } = {}) {
  const data = parseAsset(body) as AssetIn;
  await checkCompany(data.entityId);
  await checkSupplier(data);
  const number = opts.number ?? null;
  if (number && !(await numberFree(number))) throw new AssetInputError(`${number} is already on an asset or a kit label`);
  for (let tries = 0; ; tries++) {
    const n = number ?? nextAssetNumbers(await takenNumbers())[0];
    try {
      const a = await prisma.asset.create({ data: { ...data, number: n, createdById: v.userId }, select: ASSET_SELECT });
      await logEvent(a.id, opts.event ? "imported" : "added", opts.event ?? `Added to the register as ${n}`, v);
      // Stage 2: its type's checks (PAT, service…)
      const { addTypeChecks } = await import("@/lib/assetChecks");
      await addTypeChecks(a.id, a.type, v);
      return a;
    } catch (e) {
      // Two people adding at once can pick the same next number: try the one after
      if (!number && tries < 3 && (e as { code?: string }).code === "P2002") continue;
      throw e;
    }
  }
}

export async function updateAsset(id: number, body: Record<string, unknown>, v: AssetViewer) {
  const before = await prisma.asset.findUnique({ where: { id } });
  if (!before) return null;
  const data = parseAsset(body, true);
  // Stage 7: disposing of it needs a director's approval, and lost or stolen has its steps, so neither is a plain edit.
  if (data.status !== undefined && data.status !== before.status) {
    if (data.status === "disposed") throw new AssetInputError("Use Dispose of it on the asset's page: a director approves it");
    if (data.status === "lost") throw new AssetInputError("Use Lost or stolen on the asset's page: it walks you through the steps");
    if (data.status === "moved" || before.status === "moved") throw new AssetInputError("Moving to and from Kit and stock goes through Move to Kit and stock: a director approves it");
    if (before.status === "disposed" && v.role !== "admin") throw new AssetInputError("Only a director can bring back a disposed asset");
    if (before.status === "lost" && (await prisma.assetLoss.count({ where: { assetId: id, closedAt: null } }))) throw new AssetInputError("Use It's turned up on its lost or stolen report");
  }
  await checkCompany(data.entityId);
  if ("supplierId" in data) { if (data.supplierId) await checkSupplier(data); }
  const next: Partial<AssetIn> & { number?: string } = { ...data };
  if (typeof body.number === "string") {
    const n = cleanAssetNumber(body.number);
    if (n !== before.number) {
      if (!validAssetNumber(n)) throw new AssetInputError("An asset number is 3 to 40 letters, digits, dashes or dots");
      if (!(await numberFree(n, id))) throw new AssetInputError(`${n} is already on an asset or a kit label`);
      next.number = n;
    }
  }
  const words = changeText(before as unknown as Record<string, unknown>, data);
  const a = await prisma.asset.update({ where: { id }, data: next, select: ASSET_SELECT });
  if (data.type && data.type !== before.type) { const { addTypeChecks } = await import("@/lib/assetChecks"); await addTypeChecks(id, data.type, v); }
  if (next.number) await logEvent(id, "edited", `Number changed from ${before.number} to ${next.number}: print a new label`, v);
  if (words) await logEvent(id, data.status !== undefined && data.status !== before.status ? "status" : words.startsWith("Moved") ? "moved" : "edited", words, v);
  return a;
}

/** One asset by its id or its number (what a label holds). */
export async function findAsset(idOrNumber: string) {
  const s = decodeURIComponent(idOrNumber);
  if (/^\d+$/.test(s)) {
    // Stage 8: a kit label moved into Assets keeps its number, which may be all digits (e.g. 01140)
    if (s.startsWith("0") || s.length >= 5) { const byNumber = await prisma.asset.findUnique({ where: { number: s }, select: ASSET_SELECT }); if (byNumber) return byNumber; }
    return prisma.asset.findUnique({ where: { id: Number(s) }, select: ASSET_SELECT });
  }
  return prisma.asset.findUnique({ where: { number: s.trim().toUpperCase() }, select: ASSET_SELECT });
}

const DATA_URL = /^data:([\w.+-]+\/[\w.+-]+);base64,([\s\S]+)$/;
const OK_MIME = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/;
/** Photos, receipts and other papers ({ name, dataUrl, kind }), up to 12 on an asset, 15 MB each. */
export async function addAssetFiles(assetId: number, raw: unknown, v: AssetViewer) {
  if (!Array.isArray(raw) || !raw.length) throw new AssetInputError("Pick a file");
  const room = MAX_ASSET_FILES - (await prisma.assetFile.count({ where: { assetId } }));
  if (raw.length > room) throw new AssetInputError(room > 0 ? `${MAX_ASSET_FILES} files at most on an asset: room for ${room} more` : `${MAX_ASSET_FILES} files at most on an asset: delete one first`);
  const files = raw.map(f => {
    const o = (f ?? {}) as { name?: unknown; dataUrl?: unknown; kind?: unknown };
    const m = typeof o.dataUrl === "string" ? DATA_URL.exec(o.dataUrl) : null;
    if (!m || !OK_MIME.test(m[1])) throw new AssetInputError("Photos (JPEG, PNG, HEIC) or PDFs only");
    const buffer = Buffer.from(m[2], "base64");
    if (buffer.length > 15 * 1024 * 1024) throw new AssetInputError("15 MB at most for each file");
    const kind = typeof o.kind === "string" && o.kind in FILE_KINDS ? o.kind : m[1] === "application/pdf" ? "receipt" : "photo";
    return { name: (typeof o.name === "string" && o.name.trim() ? o.name.trim() : `${kind}.${m[1].split("/")[1]}`).slice(0, 120), mime: m[1], buffer, kind };
  });
  for (const f of files) {
    const saved = await saveFile("assets", f.name, f.buffer, f.mime);
    await prisma.assetFile.create({ data: { assetId, kind: f.kind, name: f.name, mime: f.mime, fileKey: saved.key, data: saved.base64 ?? "", createdById: v.userId } });
  }
  await logEvent(assetId, "file", files.length === 1 ? `Added ${FILE_KINDS[files[0].kind as keyof typeof FILE_KINDS].toLowerCase()}: ${files[0].name}` : `Added ${files.length} files`, v);
}

export async function deleteAssetFile(id: number, v: AssetViewer) {
  const f = await prisma.assetFile.findUnique({ where: { id } });
  if (!f) return false;
  await prisma.assetFile.delete({ where: { id } });
  await removeFile(f.fileKey).catch(() => {});
  await logEvent(f.assetId, "file", `Deleted ${f.name}`, v);
  return true;
}

/** Bring in rows read from a sheet (readImport). Rows with errors are skipped; numbers kept where given. */
export async function importAssets(rows: { line: number; number: string | null; asset: Partial<AssetIn> | null; error: string | null }[], v: AssetViewer) {
  const made: string[] = [];
  const skipped: { line: number; error: string }[] = [];
  for (const r of rows) {
    if (r.error || !r.asset) { skipped.push({ line: r.line, error: r.error ?? "Couldn't read this row" }); continue; }
    try {
      const a = await createAsset(r.asset as Record<string, unknown>, v, { number: r.number, event: `Imported from a spreadsheet (row ${r.line})` });
      made.push(a.number);
    } catch (e) {
      if (e instanceof AssetInputError) skipped.push({ line: r.line, error: e.message });
      else throw e;
    }
  }
  return { made, skipped };
}
