// Marketing › Competitors, PR & bids: the tender marketing pack (stage 3d-3). For PSG staff who can
// see the tender. GET: the tenders to choose from; with ?tenderId= (and ?brandId=), what could go in
// its pack (the brand bidding, or the one chosen, its cleared photos, the case studies, best matches ticked, and our figures).
// POST { tenderId, brandId, photoIds, caseIds, intro }: the pack as a PDF. Only photos the client
// has cleared go in; a client not cleared to be named isn't named.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { tenderViewer, visibleTenders } from "@/lib/tenders";
import { caseStudyText } from "@/lib/bidCore";
import { MAX_PACK_CASES, MAX_PACK_PHOTOS, matchCaseStudies, packPhoto } from "@/lib/marketingAwardsCore";
import { CASE_SELECT, brandFigures } from "@/lib/marketingAwards";
import { buildTenderPackPdf, type PackPhoto } from "@/lib/marketingPackPdf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PHOTO = { id: true, title: true, kind: true, rights: true, fileMime: true, fileKey: true, fileData: true, creditLine: true, needsCredit: true, brandId: true } as const;

async function who() {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const v = await tenderViewer();
  if ("error" in v) return { error: v.error };
  return { m, v };
}
const photosFor = async (brandId: number) => {
  const b = await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { accountsFromId: true } });
  const brands = [brandId, ...(b?.accountsFromId ? [b.accountsFromId] : [])];
  const all = await prisma.marketingAsset.findMany({ where: { kind: "photo", rights: "cleared", OR: [{ brandId: { in: brands } }, { brandId: null }] }, orderBy: { createdAt: "desc" }, take: 60, select: PHOTO });
  return all.filter(packPhoto);
};

export async function GET(req: Request) {
  const w = await who();
  if ("error" in w) return w.error;
  const q = new URL(req.url).searchParams;
  const tenderId = Number(q.get("tenderId"));
  const askedBrand = Number(q.get("brandId"));
  if (!tenderId) {
    const tenders = await prisma.tender.findMany({ where: { ...visibleTenders(w.v), stage: { not: "result" } }, orderBy: [{ closesAt: "asc" }, { id: "desc" }], take: 100, select: { id: true, title: true, buyer: true, closesAt: true } });
    return NextResponse.json({ tenders });
  }
  const t = await prisma.tender.findFirst({ where: { id: tenderId, ...visibleTenders(w.v) }, select: { id: true, title: true, buyer: true, summary: true, venue: true, bidEntityId: true } });
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const brands = await prisma.marketingBrand.findMany({ where: w.m.limit === null ? {} : { entityId: { in: w.m.limit } }, orderBy: { id: "asc" }, select: { id: true, name: true, entityId: true } });
  const brand = brands.find(b => b.id === askedBrand) ?? brands.find(b => b.entityId != null && b.entityId === t.bidEntityId) ?? brands[0];
  const cases = await prisma.caseStudy.findMany({ where: { archived: false }, orderBy: [{ startDate: "desc" }, { id: "desc" }], take: 200, select: CASE_SELECT });
  const best = matchCaseStudies(t, cases, MAX_PACK_CASES).map(c => c.id);
  const photos = brand ? await photosFor(brand.id) : [];
  return NextResponse.json({
    tender: { id: t.id, title: t.title, buyer: t.buyer },
    brands: brands.map(b => ({ id: b.id, name: b.name })), brandId: brand?.id ?? null,
    cases: cases.map(c => ({ id: c.id, title: c.okToName ? c.title : `${c.title} (client not cleared to name)`, sectors: c.sectors, chosen: best.includes(c.id) })),
    photos: photos.map((p, i) => ({ id: p.id, title: p.title, chosen: i < MAX_PACK_PHOTOS })),
    figures: brand ? (await brandFigures(brand.id)).lines : [],
  });
}

export async function POST(req: Request) {
  const w = await who();
  if ("error" in w) return w.error;
  const b = await req.json().catch(() => ({}));
  const t = await prisma.tender.findFirst({ where: { id: Number(b.tenderId) || 0, ...visibleTenders(w.v) }, select: { id: true, title: true, buyer: true } });
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await seesBrand(w.m, brandId))) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  const brand = await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { name: true, color: true, website: true } });
  if (!brand) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  const num = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  const caseIds = num(b.caseIds).slice(0, MAX_PACK_CASES), photoIds = num(b.photoIds).slice(0, MAX_PACK_PHOTOS);
  const cases = (await prisma.caseStudy.findMany({ where: { id: { in: caseIds }, archived: false }, select: CASE_SELECT })).sort((x, y) => caseIds.indexOf(x.id) - caseIds.indexOf(y.id));
  // Checked again here: only cleared photos of this brand (or its accounts' brand, or no brand)
  const allowed = new Map((await photosFor(brandId)).map(p => [p.id, p]));
  const photos: PackPhoto[] = [];
  for (const id of photoIds) {
    const p = allowed.get(id);
    if (!p) continue;
    const buf = await loadFile(p.fileKey, p.fileData).catch(() => null);
    if (!buf || buf.length > 8_000_000) continue;
    photos.push({ dataUrl: `data:${p.fileMime};base64,${buf.toString("base64")}`, format: p.fileMime === "image/png" ? "PNG" : "JPEG", caption: p.needsCredit && p.creditLine ? p.creditLine : null });
  }
  const intro = typeof b.intro === "string" && b.intro.trim() ? b.intro.trim().slice(0, 2000) : null;
  const doc = buildTenderPackPdf({
    brand: brand.name, color: brand.color, tender: t.title, buyer: t.buyer, intro, website: brand.website,
    figures: (await brandFigures(brandId)).lines,
    cases: cases.map(c => { const [head, ...rest] = caseStudyText(c).split("\n\n"); return { title: head.replace(/^Case study: /, ""), text: rest.join("\n\n") }; }),
    photos,
  });
  await prisma.marketingAudit.create({ data: { action: "posted", userId: w.m.userId, brandName: brand.name, channel: "tender_pack", title: t.title.slice(0, 200), detail: `${cases.length} case stud${cases.length === 1 ? "y" : "ies"}, ${photos.length} photo${photos.length === 1 ? "" : "s"}` } }).catch(() => {});
  const name = `${brand.name} - marketing pack - ${t.title}`.replace(/[^\w .()&-]+/g, "").slice(0, 120);
  return new NextResponse(Buffer.from(doc.output("arraybuffer")), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"` } });
}
