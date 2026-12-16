// Apps development stage 8 (15 Dec 2026), server side: an app's Rules and brand tab (legal documents with versions,
// decisions log, prices, brand kit linked to its Marketing brand). Who may look or change is checked by the caller
// (lib/appsFeed.ts requireApps). Every change writes a line in the app's history.
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile, saveFile } from "@/lib/storage";
import { londonToday } from "@/lib/today";
import type { DevActor } from "@/lib/devApps";
import {
  docFileProblem, docGaps, docKindLabel, docLine, readTaglines,
  type BrandChoice, type DecisionPatch, type DecisionView, type DocKind, type DocPatch, type DocStatus, type KitPatch, type LegalDocView, type PricePatch, type PriceView, type RulesView,
} from "@/lib/devRulesCore";

const log = (appId: number, by: DevActor, detail: string) =>
  prisma.devAppLog.create({ data: { appId, userId: by.id, userName: by.name, source: by.source ?? "hub", action: "rules", detail: detail.slice(0, 1000) } });

const DOC_SELECT = { id: true, kind: true, title: true, version: true, effectiveOn: true, status: true, url: true, fileName: true, fileMime: true, note: true, addedBy: true, createdAt: true } as const;
type DocRow = { id: number; kind: string; title: string | null; version: string; effectiveOn: string; status: string; url: string | null; fileName: string | null; fileMime: string | null; note: string | null; addedBy: string | null; createdAt: Date };
const toDoc = (r: DocRow): LegalDocView => ({
  id: r.id, kind: r.kind as DocKind, title: r.title, version: r.version, effectiveOn: r.effectiveOn, status: r.status as DocStatus, url: r.url,
  fileName: r.fileName, hasFile: !!r.fileMime, note: r.note, addedBy: r.addedBy, createdAt: r.createdAt.toISOString(),
});
const toDecision = (r: { id: number; decidedOn: string; title: string; why: string | null; who: string | null; createdAt: Date }): DecisionView => ({ ...r, createdAt: r.createdAt.toISOString() });
const toPrice = (r: { id: number; name: string; price: string; fromDate: string | null; untilDate: string | null; note: string | null }): PriceView =>
  ({ id: r.id, name: r.name, price: r.price, fromDate: r.fromDate, untilDate: r.untilDate, note: r.note });

/** Everything on the Rules and brand tab. */
export async function rulesFor(appId: number): Promise<RulesView> {
  const [app, docs, decisions, prices, brands] = await Promise.all([
    prisma.devApp.findUniqueOrThrow({ where: { id: appId }, select: { brandId: true, psgLine: true, taglines: true, childrensData: true } }),
    prisma.devLegalDoc.findMany({ where: { appId }, select: DOC_SELECT, orderBy: [{ effectiveOn: "desc" }, { id: "desc" }] }),
    prisma.devDecision.findMany({ where: { appId }, orderBy: [{ decidedOn: "desc" }, { id: "desc" }] }),
    prisma.devPrice.findMany({ where: { appId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    brandChoices(),
  ]);
  const brand = app.brandId ? brands.find(b => b.id === app.brandId) ?? null : null;
  const logos = brand ? await prisma.marketingAsset.findMany({ where: { brandId: brand.id, kind: "logo", rights: { not: "not_for_use" } }, select: { id: true, title: true }, orderBy: { id: "desc" }, take: 12 }) : [];
  return {
    docs: docs.map(toDoc), decisions: decisions.map(toDecision), prices: prices.map(toPrice), brands,
    kit: { brand: brand ? { ...brand, logos } : null, psgLine: app.psgLine, taglines: readTaglines(app.taglines), childrensData: app.childrensData },
  };
}

export const brandChoices = (): Promise<BrandChoice[]> =>
  prisma.marketingBrand.findMany({ where: { active: true }, select: { id: true, name: true, color: true, website: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });

/** What each launching or live app is missing (privacy, terms, a DPIA), for the All apps page and Waiting on you. */
export async function legalGaps(): Promise<{ key: string; name: string; gaps: string[] }[]> {
  const today = londonToday();
  const apps = await prisma.devApp.findMany({ where: { OR: [{ stage: { in: ["launching", "live"] } }, { childrensData: true }] }, select: { id: true, key: true, name: true, stage: true, childrensData: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const docs = await prisma.devLegalDoc.findMany({ where: { appId: { in: apps.map(a => a.id) } }, select: { ...DOC_SELECT, appId: true } });
  return apps.map(a => ({ key: a.key, name: a.name, gaps: docGaps(docs.filter(d => d.appId === a.id).map(toDoc), a.stage, a.childrensData, today) })).filter(a => a.gaps.length);
}

// ── Legal documents ──────────────────────────────────────────────────────────────────────────────────────
export type DocFile = { name: string; mime: string; buffer: ArrayBuffer };

export async function addDoc(appId: number, patch: DocPatch, file: DocFile | null, by: DevActor): Promise<LegalDocView | { error: string }> {
  if (file) { const p = docFileProblem(file.name, file.mime, file.buffer.byteLength); if (p) return { error: p }; }
  if (!patch.url && !file) return { error: "Give the link to the live page, or add the file" };
  const stored = file ? await saveFile("app-legal", file.name, file.buffer, file.mime) : null;
  const r = await prisma.devLegalDoc.create({
    data: { appId, kind: patch.kind!, version: patch.version!, effectiveOn: patch.effectiveOn!, status: patch.status ?? "live", title: patch.title ?? null, url: patch.url ?? null, note: patch.note ?? null, addedBy: by.name,
      ...(file && stored ? { fileName: file.name.slice(0, 200), fileMime: file.mime, fileSize: file.buffer.byteLength, fileKey: stored.key, fileData: stored.base64 } : {}) },
    select: DOC_SELECT,
  });
  await log(appId, by, `Legal: added ${docLine(r)}`);
  return toDoc(r);
}

export async function updateDoc(appId: number, id: number, patch: DocPatch, file: DocFile | null, by: DevActor): Promise<LegalDocView | { error: string } | null> {
  const before = await prisma.devLegalDoc.findFirst({ where: { id, appId }, select: { ...DOC_SELECT, fileKey: true } });
  if (!before) return null;
  if (file) { const p = docFileProblem(file.name, file.mime, file.buffer.byteLength); if (p) return { error: p }; }
  const url = "url" in patch ? patch.url : before.url;
  if (!url && !file && !before.fileMime) return { error: "Give the link to the live page, or add the file" };
  const stored = file ? await saveFile("app-legal", file.name, file.buffer, file.mime) : null;
  const r = await prisma.devLegalDoc.update({
    where: { id },
    data: { ...patch, ...(file && stored ? { fileName: file.name.slice(0, 200), fileMime: file.mime, fileSize: file.buffer.byteLength, fileKey: stored.key, fileData: stored.base64 } : {}) },
    select: DOC_SELECT,
  });
  if (file && before.fileKey) await removeFile(before.fileKey).catch(() => undefined);
  const what = [patch.status && patch.status !== before.status ? (patch.status === "live" ? "made live" : "made a draft") : null, file ? "new file" : null].filter(Boolean).join(", ");
  await log(appId, by, `Legal: changed ${docLine(r)}${what ? `: ${what}` : ""}`);
  return toDoc(r);
}

export async function deleteDoc(appId: number, id: number, by: DevActor): Promise<boolean> {
  const r = await prisma.devLegalDoc.findFirst({ where: { id, appId }, select: { ...DOC_SELECT, fileKey: true } });
  if (!r) return false;
  await prisma.devLegalDoc.delete({ where: { id } });
  if (r.fileKey) await removeFile(r.fileKey).catch(() => undefined);
  await log(appId, by, `Legal: removed ${docLine(r)}`);
  return true;
}

/** A version's file, to download. */
export async function docFile(appId: number, id: number): Promise<{ name: string; mime: string; data: Buffer } | null> {
  const r = await prisma.devLegalDoc.findFirst({ where: { id, appId }, select: { kind: true, version: true, fileName: true, fileMime: true, fileKey: true, fileData: true } });
  if (!r?.fileMime) return null;
  const data = await loadFile(r.fileKey, r.fileData);
  return data ? { name: r.fileName ?? `${docKindLabel(r.kind)} ${r.version}`, mime: r.fileMime, data } : null;
}

// ── Decisions log ────────────────────────────────────────────────────────────────────────────────────────
export async function addDecision(appId: number, patch: DecisionPatch, by: DevActor): Promise<DecisionView> {
  const r = await prisma.devDecision.create({ data: { appId, decidedOn: patch.decidedOn!, title: patch.title!, why: patch.why ?? null, who: patch.who ?? by.name } });
  await log(appId, by, `Decision (${r.decidedOn}): ${r.title}`);
  return toDecision(r);
}
export async function updateDecision(appId: number, id: number, patch: DecisionPatch, by: DevActor): Promise<DecisionView | null> {
  if (!(await prisma.devDecision.findFirst({ where: { id, appId }, select: { id: true } }))) return null;
  const r = await prisma.devDecision.update({ where: { id }, data: patch });
  await log(appId, by, `Decision changed: ${r.title}`);
  return toDecision(r);
}
export async function deleteDecision(appId: number, id: number, by: DevActor): Promise<boolean> {
  const r = await prisma.devDecision.findFirst({ where: { id, appId } });
  if (!r) return false;
  await prisma.devDecision.delete({ where: { id } });
  await log(appId, by, `Decision removed: ${r.title}`);
  return true;
}

// ── Prices and fees ──────────────────────────────────────────────────────────────────────────────────────
export async function addPrice(appId: number, patch: PricePatch, by: DevActor): Promise<PriceView> {
  const last = await prisma.devPrice.findFirst({ where: { appId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const r = await prisma.devPrice.create({ data: { appId, name: patch.name!, price: patch.price!, fromDate: patch.fromDate ?? null, untilDate: patch.untilDate ?? null, note: patch.note ?? null, sortOrder: (last?.sortOrder ?? 0) + 10 } });
  await log(appId, by, `Price: ${r.name} ${r.price}${r.fromDate ? ` from ${r.fromDate}` : ""}`);
  return toPrice(r);
}
export async function updatePrice(appId: number, id: number, patch: PricePatch, by: DevActor): Promise<PriceView | { error: string } | null> {
  const before = await prisma.devPrice.findFirst({ where: { id, appId } });
  if (!before) return null;
  const from = "fromDate" in patch ? patch.fromDate : before.fromDate, until = "untilDate" in patch ? patch.untilDate : before.untilDate;
  if (from && until && until < from) return { error: "Until must be on or after From" };
  const r = await prisma.devPrice.update({ where: { id }, data: patch });
  const changed = r.price !== before.price ? `${before.price} → ${r.price}` : r.untilDate !== before.untilDate ? (r.untilDate ? `ends ${r.untilDate}` : "no end date") : "details changed";
  await log(appId, by, `Price: ${r.name}: ${changed}`);
  return toPrice(r);
}
export async function deletePrice(appId: number, id: number, by: DevActor): Promise<boolean> {
  const r = await prisma.devPrice.findFirst({ where: { id, appId } });
  if (!r) return false;
  await prisma.devPrice.delete({ where: { id } });
  await log(appId, by, `Price removed: ${r.name} ${r.price}`);
  return true;
}

// ── Brand kit ────────────────────────────────────────────────────────────────────────────────────────────
export async function saveKit(appId: number, patch: KitPatch, by: DevActor): Promise<{ ok: true } | { error: string }> {
  const before = await prisma.devApp.findUniqueOrThrow({ where: { id: appId }, select: { brandId: true, psgLine: true, taglines: true, childrensData: true, brand: { select: { name: true } } } });
  let brandName: string | null = null;
  if (patch.brandId) {
    const b = await prisma.marketingBrand.findFirst({ where: { id: patch.brandId, active: true }, select: { name: true } });
    if (!b) return { error: "That Marketing brand isn't there" };
    brandName = b.name;
  }
  await prisma.devApp.update({ where: { id: appId }, data: patch });
  const parts: string[] = [];
  if ("brandId" in patch && patch.brandId !== before.brandId) parts.push(patch.brandId ? `Marketing brand: ${brandName}` : "no Marketing brand");
  if (patch.psgLine !== undefined && patch.psgLine !== before.psgLine) parts.push(patch.psgLine ? `carries "A Production Solutions Group product"` : `doesn't carry "A Production Solutions Group product"`);
  if (patch.taglines !== undefined && patch.taglines !== before.taglines) parts.push("taglines changed");
  if (patch.childrensData !== undefined && patch.childrensData !== before.childrensData) parts.push(patch.childrensData ? "holds children's data (DPIA needed)" : "no children's data");
  if (parts.length) await log(appId, by, `Brand kit: ${parts.join(", ")}`);
  return { ok: true };
}

/** Makes a Marketing brand for an app with none (its name, colour and live site), and links it. */
export async function makeBrand(app: { id: number; name: string; colour: string | null; liveUrl: string | null }, by: DevActor): Promise<{ ok: true; brandId: number } | { error: string }> {
  const has = await prisma.devApp.findUniqueOrThrow({ where: { id: app.id }, select: { brandId: true } });
  if (has.brandId) return { error: "It already has a Marketing brand" };
  const same = await prisma.marketingBrand.findFirst({ where: { name: app.name, active: true }, select: { id: true } });
  if (same) return { error: `Marketing already has a brand called ${app.name}: pick it instead` };
  const last = await prisma.marketingBrand.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const b = await prisma.marketingBrand.create({ data: { name: app.name, color: app.colour?.toLowerCase() ?? null, website: app.liveUrl, sortOrder: (last?.sortOrder ?? 0) + 10 } });
  await prisma.devApp.update({ where: { id: app.id }, data: { brandId: b.id } });
  await log(app.id, by, `Brand kit: made the Marketing brand ${b.name}`);
  return { ok: true, brandId: b.id };
}

/** One of the linked brand's logos, to show on the tab (only a logo of this app's brand, never anything else). */
export async function brandLogo(appId: number, assetId: number): Promise<{ mime: string; data: Buffer } | null> {
  const app = await prisma.devApp.findUnique({ where: { id: appId }, select: { brandId: true } });
  if (!app?.brandId) return null;
  const a = await prisma.marketingAsset.findFirst({ where: { id: assetId, brandId: app.brandId, kind: "logo", rights: { not: "not_for_use" } }, select: { fileMime: true, fileKey: true, fileData: true } });
  if (!a || !/^image\/(png|jpe?g|webp|gif)$/.test(a.fileMime)) return null; // never SVG: it could carry script
  const data = await loadFile(a.fileKey, a.fileData);
  return data ? { mime: a.fileMime, data } : null;
}
