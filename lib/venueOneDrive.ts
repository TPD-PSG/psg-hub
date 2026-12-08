// Venue documents from the SharePoint venue library (8 Dec 2026, Toby: OneDrive → Hub only). The Hub
// reads the library through its Microsoft 365 app (Graph, read only): it lists the folders down to the
// venue folders, suggests each venue's folder by name for staff to confirm, then copies the files in a
// linked folder into the venue's documents and keeps them in step. Nothing is ever written to OneDrive.
// Rules in lib/venueOneDriveCore.ts.
import { prisma } from "@/lib/prisma";
import { graphAppToken, mailConfigured } from "@/lib/mail";
import { saveFile, removeFile } from "@/lib/storage";
import { INDEX_DEPTH, MAX_FILES, MAX_FILE_BYTES, SKIP_FOLDER, SYNC_EVERY_HOURS, bestFolder, guessKind, isShareLink, joinPath, mimeFor, shareIdFor } from "@/lib/venueOneDriveCore";

const G = "https://graph.microsoft.com/v1.0";
export const LINK_SETTING = "venue-onedrive-link";
const INDEXED_SETTING = "venue-onedrive-indexed";
/** The venue library Toby shared on 8 Dec 2026, used until an admin sets another. */
const DEFAULT_LINK = "https://productionsolutionsgroup.sharepoint.com/:f:/s/VenuesDatabase/IgCnTWB8YC99Rr2JrPjiESAUAWry8ZOu94d-Mu1_xtDdsaQ";

export async function libraryLink(): Promise<string> {
  const s = await prisma.setting.findUnique({ where: { key: LINK_SETTING } });
  return s?.value || DEFAULT_LINK;
}
export async function setLibraryLink(link: string) {
  if (!isShareLink(link)) return { error: "Paste a SharePoint or OneDrive folder link (from Copy link)" };
  await prisma.setting.upsert({ where: { key: LINK_SETTING }, create: { key: LINK_SETTING, value: link.trim() }, update: { value: link.trim() } });
  return { ok: true };
}

type Item = { id: string; name: string; webUrl?: string; size?: number; lastModifiedDateTime?: string; folder?: { childCount: number }; file?: { mimeType?: string }; parentReference?: { driveId?: string } };

/** Plain words for what went wrong talking to Microsoft 365. */
function graphError(status: number, body: string): Error {
  if (status === 401 || status === 403) return new Error("The Hub isn't allowed to read the venue library yet. In Microsoft Entra, give the Hub's app the Sites.Read.All permission (Application) and grant admin consent.");
  if (status === 404) return new Error("The venue library link doesn't open any more. Paste a fresh folder link on Venues › OneDrive.");
  return new Error(`Microsoft 365 said no (${status}): ${body.slice(0, 160)}`);
}

async function graph<T>(path: string): Promise<T> {
  const token = await graphAppToken();
  const res = await fetch(path.startsWith("http") ? path : `${G}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw graphError(res.status, await res.text().catch(() => ""));
  return res.json() as Promise<T>;
}
/** Every child of a folder (following Graph's pages). */
async function children(driveId: string, itemId: string): Promise<Item[]> {
  const out: Item[] = [];
  let next: string | undefined = `/drives/${driveId}/items/${itemId}/children?$top=200&$select=id,name,webUrl,size,lastModifiedDateTime,folder,file`;
  while (next && out.length < 5000) {
    const page: { value: Item[]; "@odata.nextLink"?: string } = await graph(next);
    out.push(...page.value);
    next = page["@odata.nextLink"];
  }
  return out;
}
async function download(driveId: string, itemId: string): Promise<Buffer> {
  const token = await graphAppToken();
  const res = await fetch(`${G}/drives/${driveId}/items/${itemId}/content`, { headers: { Authorization: `Bearer ${token}` }, redirect: "follow", signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw graphError(res.status, await res.text().catch(() => ""));
  return Buffer.from(await res.arrayBuffer());
}

/** Is the Microsoft 365 app set up at all (the AZURE_* variables)? */
export const oneDriveConfigured = () => mailConfigured();

/**
 * Read the library's folders, down to the venue folders, into VenueFolder (skipping "OLD DO NOT USE"
 * and the like). Folders no longer there are dropped; venues linked to them keep their link and show
 * an error at their next sync.
 */
export async function indexFolders(): Promise<{ folders: number }> {
  const root = await graph<Item>(`/shares/${shareIdFor(await libraryLink())}/driveItem?$select=id,name,parentReference`);
  const driveId = root.parentReference?.driveId;
  if (!driveId) throw new Error("Couldn't find the venue library's drive from the link");
  const seenAt = new Date();
  const found: { itemId: string; driveId: string; name: string; path: string; depth: number; webUrl: string | null }[] = [];
  let level: { id: string; parts: string[] }[] = [{ id: root.id, parts: [] }];
  for (let depth = 1; depth <= INDEX_DEPTH && level.length; depth++) {
    const next: typeof level = [];
    for (const f of level) {
      for (const c of await children(driveId, f.id)) {
        if (!c.folder || SKIP_FOLDER.test(c.name)) continue;
        const parts = [...f.parts, c.name];
        found.push({ itemId: c.id, driveId, name: c.name, path: joinPath(parts), depth, webUrl: c.webUrl ?? null });
        next.push({ id: c.id, parts });
      }
      if (found.length > 4000) break;
    }
    level = next;
  }
  for (const f of found) await prisma.venueFolder.upsert({ where: { itemId: f.itemId }, create: { ...f, seenAt }, update: { ...f, seenAt } });
  await prisma.venueFolder.deleteMany({ where: { seenAt: { lt: seenAt } } });
  await prisma.setting.upsert({ where: { key: INDEXED_SETTING }, create: { key: INDEXED_SETTING, value: seenAt.toISOString() }, update: { value: seenAt.toISOString() } });
  return { folders: found.length };
}

export async function lastIndexed(): Promise<string | null> {
  return (await prisma.setting.findUnique({ where: { key: INDEXED_SETTING } }))?.value ?? null;
}

/** Each unlinked venue's best folder by name (none when two fit equally), best matches first. */
export async function suggestions() {
  const [venues, folders, linked] = await Promise.all([
    prisma.venue.findMany({ where: { oneDriveItemId: null }, select: { id: true, name: true, aliases: true, city: true }, orderBy: { name: "asc" } }),
    prisma.venueFolder.findMany({ select: { itemId: true, name: true, path: true, depth: true, webUrl: true } }),
    prisma.venue.findMany({ where: { oneDriveItemId: { not: null } }, select: { oneDriveItemId: true } }),
  ]);
  const taken = new Set(linked.map(l => l.oneDriveItemId!));
  return venues.flatMap(v => {
    const b = bestFolder(v, folders, taken);
    return b ? [{ venue: { id: v.id, name: v.name, city: v.city }, folder: b.folder, score: b.score }] : [];
  }).sort((a, b) => b.score - a.score || a.venue.name.localeCompare(b.venue.name));
}

/** Folders to pick from by hand: by name or path, the likeliest venue folders first. */
export async function searchFolders(q: string) {
  const t = q.trim();
  const rows = await prisma.venueFolder.findMany({ where: t ? { OR: [{ name: { contains: t } }, { path: { contains: t } }] } : {}, select: { itemId: true, name: true, path: true, depth: true }, take: 200 });
  return rows.sort((a, b) => Math.abs(a.depth - 3) - Math.abs(b.depth - 3) || a.path.localeCompare(b.path)).slice(0, 40);
}

/** Link a venue to a folder from the index (or unlink: its copied files go; files added in the Hub stay). */
export async function linkVenue(venueId: number, itemId: string | null, userId: number) {
  if (itemId == null) {
    const docs = await prisma.venueDocument.findMany({ where: { venueId, sourceItemId: { not: null } }, select: { id: true, fileKey: true } });
    for (const d of docs) await removeFile(d.fileKey).catch(() => {});
    await prisma.venueDocument.deleteMany({ where: { id: { in: docs.map(d => d.id) } } });
    await prisma.venue.update({ where: { id: venueId }, data: { oneDriveItemId: null, oneDriveDriveId: null, oneDrivePath: null, oneDriveUrl: null, oneDriveSyncedAt: null, oneDriveError: null, oneDriveLinkedById: null } });
    return { ok: true as const, removed: docs.length };
  }
  const f = await prisma.venueFolder.findUnique({ where: { itemId } });
  if (!f) return { error: "That folder isn't in the venue library" };
  const other = await prisma.venue.findFirst({ where: { oneDriveItemId: itemId, id: { not: venueId } }, select: { name: true } });
  if (other) return { error: `That folder is already linked to ${other.name}` };
  await prisma.venue.update({ where: { id: venueId }, data: { oneDriveItemId: f.itemId, oneDriveDriveId: f.driveId, oneDrivePath: f.path, oneDriveUrl: f.webUrl, oneDriveSyncedAt: null, oneDriveError: null, oneDriveLinkedById: userId } });
  return { ok: true as const, removed: 0 };
}

/**
 * Copy a linked venue's folder into its documents: new files are added, changed ones replaced, and ones
 * gone from the folder removed. Files added in the Hub are never touched. Subfolders are read too (their
 * name is kept with each file). Big files (over 25 MB) aren't copied.
 */
export async function syncVenue(venueId: number): Promise<{ added: number; updated: number; removed: number; skipped: number } | { error: string }> {
  const v = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true, oneDriveItemId: true, oneDriveDriveId: true } });
  if (!v?.oneDriveItemId || !v.oneDriveDriveId) return { error: "This venue isn't linked to a OneDrive folder" };
  const driveId = v.oneDriveDriveId;
  try {
    // Every file in the folder and its subfolders (three levels down)
    const files: (Item & { sub: string })[] = [];
    let level: { id: string; sub: string }[] = [{ id: v.oneDriveItemId, sub: "" }];
    for (let d = 0; d < 4 && level.length && files.length < MAX_FILES; d++) {
      const next: typeof level = [];
      for (const f of level) for (const c of await children(driveId, f.id)) {
        if (c.folder) { if (!SKIP_FOLDER.test(c.name)) next.push({ id: c.id, sub: f.sub ? `${f.sub} › ${c.name}` : c.name }); }
        else if (c.file && files.length < MAX_FILES) files.push({ ...c, sub: f.sub });
      }
      level = next;
    }
    const have = await prisma.venueDocument.findMany({ where: { venueId, sourceItemId: { not: null } }, select: { id: true, sourceItemId: true, sourceModified: true, fileKey: true, kind: true } });
    const byItem = new Map(have.map(h => [h.sourceItemId!, h]));
    let added = 0, updated = 0, skipped = 0;
    for (const f of files) {
      const modified = f.lastModifiedDateTime ? new Date(f.lastModifiedDateTime) : null;
      const was = byItem.get(f.id);
      byItem.delete(f.id);
      if ((f.size ?? 0) > MAX_FILE_BYTES) { skipped++; continue; }
      // A file still "Other" gets another try with the latest types (a type someone picked is kept)
      const kind = was?.kind === "other" ? guessKind(f.name, f.sub) : undefined;
      if (was && was.sourceModified && modified && was.sourceModified.getTime() >= modified.getTime()) {
        await prisma.venueDocument.update({ where: { id: was.id }, data: { sourceFolder: f.sub || null, sourceUrl: f.webUrl ?? null, ...(kind ? { kind } : {}) } });
        continue;
      }
      const mime = mimeFor(f.name, f.file?.mimeType);
      const stored = await saveFile("venue-documents", f.name, await download(driveId, f.id), mime);
      const data = { name: f.name.slice(0, 200), mime, file: stored.base64 ?? "", fileKey: stored.key, sourceModified: modified, sourceFolder: f.sub || null, sourceUrl: f.webUrl ?? null };
      if (was) {
        await prisma.venueDocument.update({ where: { id: was.id }, data: { ...data, ...(kind ? { kind } : {}) } });
        await removeFile(was.fileKey).catch(() => {});
        updated++;
      } else {
        await prisma.venueDocument.create({ data: { ...data, venueId, sourceItemId: f.id, kind: guessKind(f.name, f.sub) } });
        added++;
      }
    }
    // Gone from the folder: gone from the Hub
    for (const gone of byItem.values()) { await prisma.venueDocument.delete({ where: { id: gone.id } }); await removeFile(gone.fileKey).catch(() => {}); }
    await prisma.venue.update({ where: { id: venueId }, data: { oneDriveSyncedAt: new Date(), oneDriveError: null } });
    return { added, updated, removed: byItem.size, skipped };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await prisma.venue.update({ where: { id: venueId }, data: { oneDriveError: msg.slice(0, 300) } });
    return { error: msg };
  }
}

/**
 * The background run: read the folders again once a day, then bring linked venues up to date (each when
 * it's due, every 30 minutes), for up to `budgetMs`. Says how many venues are still waiting.
 */
export async function runSync(budgetMs = 50_000) {
  const start = Date.now();
  const last = await lastIndexed();
  let indexed: number | null = null;
  if (!last || Date.now() - Date.parse(last) > 24 * 3600_000) indexed = (await indexFolders()).folders;
  const due = await prisma.venue.findMany({
    where: { oneDriveItemId: { not: null }, OR: [{ oneDriveSyncedAt: null }, { oneDriveSyncedAt: { lt: new Date(Date.now() - SYNC_EVERY_HOURS * 3600_000) } }] },
    select: { id: true }, orderBy: { oneDriveSyncedAt: { sort: "asc", nulls: "first" } },
  });
  let synced = 0, failed = 0;
  for (const v of due) {
    if (Date.now() - start > budgetMs) break;
    const r = await syncVenue(v.id);
    if ("error" in r) failed++; else synced++;
  }
  return { indexed, synced, failed, waiting: due.length - synced - failed };
}

/**
 * Sync now for every linked venue (Venues › Sync all now): venues in id order after `afterId`, for up to
 * `budgetMs`. The page calls again with `lastId` until `remaining` is 0, so each venue is tried once.
 */
export async function syncAllFrom(afterId: number, budgetMs = 45_000) {
  const start = Date.now();
  const all = await prisma.venue.findMany({ where: { oneDriveItemId: { not: null } }, select: { id: true }, orderBy: { id: "asc" } });
  const todo = all.filter(v => v.id > afterId);
  let synced = 0, failed = 0, changed = 0, lastId = afterId;
  for (const v of todo) {
    if (Date.now() - start > budgetMs) break;
    const r = await syncVenue(v.id);
    if ("error" in r) failed++; else { synced++; changed += r.added + r.updated + r.removed; }
    lastId = v.id;
  }
  return { total: all.length, done: all.length - todo.length + synced + failed, synced, failed, changed, lastId, remaining: todo.filter(v => v.id > lastId).length };
}
