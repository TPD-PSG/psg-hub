// Marketing › Assets & rights (6 Dec 2026). GET the library (?brandId, ?kind, ?rights) plus the
// productions whose photos wait for client sign-off. POST uploads files (form: files, brandId, kind,
// productionId, rights, needsCredit, creditLine, tags, title).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { assetWhere, marketingUser, productionWhere, seesBrand } from "@/lib/marketing";
import { ASSET_SELECT, ASSET_TYPES, KINDS, MAX_ASSET_BYTES, allowedRights } from "@/lib/marketingAssets";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const q = req.nextUrl.searchParams;
  const where: Record<string, unknown> = { ...assetWhere(m) };
  if (Number(q.get("brandId"))) where.brandId = Number(q.get("brandId"));
  if (q.get("kind")) where.kind = q.get("kind");
  if (q.get("rights")) where.rights = q.get("rights");
  if (Number(q.get("productionId"))) where.productionId = Number(q.get("productionId"));
  const [assets, waiting] = await Promise.all([
    prisma.marketingAsset.findMany({ where, select: ASSET_SELECT, orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.production.findMany({
      where: { ...productionWhere(m), marketingSignedOffAt: null, marketingAssets: { some: { rights: "awaiting_client" } } },
      select: {
        id: true, name: true,
        _count: { select: { marketingAssets: { where: { rights: "awaiting_client" } } } },
        marketingRightsRequests: { where: { outcome: "waiting" }, orderBy: { lastSentAt: "desc" }, take: 1, select: { id: true, toName: true, toEmail: true, sentAt: true, lastSentAt: true, reminders: true } },
      },
      orderBy: { name: "asc" },
    }),
  ]);
  return NextResponse.json({
    assets,
    waiting: waiting.map(p => ({ id: p.id, name: p.name, photos: p._count.marketingAssets, request: p.marketingRightsRequests[0] ?? null })),
  });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Send the files as a form" }, { status: 400 });
  const files = form.getAll("files").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  if (!files.length) return NextResponse.json({ error: "Choose at least one file" }, { status: 400 });
  if (files.length > 30) return NextResponse.json({ error: "Up to 30 files at a time" }, { status: 400 });
  for (const f of files) {
    if (!ASSET_TYPES[f.type]) return NextResponse.json({ error: `${f.name}: only pictures (JPEG, PNG, WebP, GIF, HEIC, SVG logos) and videos (MP4, MOV, WebM)` }, { status: 415 });
    if (f.size === 0 || f.size > MAX_ASSET_BYTES) return NextResponse.json({ error: `${f.name}: files must be under 100 MB` }, { status: 413 });
  }
  const brandId = Number(form.get("brandId")) || null;
  if (brandId && !(await seesBrand(m, brandId))) return NextResponse.json({ error: "Pick which brand it's for" }, { status: 400 });
  const productionId = Number(form.get("productionId")) || null;
  if (productionId && !(await prisma.production.findFirst({ where: { id: productionId, ...productionWhere(m) }, select: { id: true } }))) return NextResponse.json({ error: "That production isn't one you can see" }, { status: 400 });
  if (m.limit !== null && !brandId && !productionId) return NextResponse.json({ error: "Pick which brand it's for" }, { status: 400 });
  const kindIn = String(form.get("kind") ?? "");
  if (kindIn && !KINDS.includes(kindIn as (typeof KINDS)[number])) return NextResponse.json({ error: "Pick photo, logo or video" }, { status: 400 });
  const rights = await allowedRights(productionId, (form.get("rights") as string | null) || null);
  if ("error" in rights) return NextResponse.json({ error: rights.error }, { status: 400 });
  const text = (k: string, max: number) => String(form.get(k) ?? "").trim().slice(0, max) || null;
  const title = text("title", 150);
  const made = [];
  for (const f of files) {
    const stored = await saveFile("marketing", f.name || "asset", await f.arrayBuffer(), f.type);
    made.push(await prisma.marketingAsset.create({
      data: {
        title: (files.length === 1 && title) || f.name.replace(/\.[^.]+$/, "").slice(0, 150) || "Asset",
        kind: kindIn || ASSET_TYPES[f.type], brandId, productionId, rights: rights.rights,
        needsCredit: form.get("needsCredit") === "true", creditLine: text("creditLine", 200), tags: text("tags", 300),
        fileName: f.name.slice(0, 200) || "asset", fileMime: f.type, fileSize: f.size, fileKey: stored.key, fileData: stored.base64, uploadedById: m.userId,
      },
      select: ASSET_SELECT,
    }));
  }
  return NextResponse.json({ assets: made }, { status: 201 });
}
