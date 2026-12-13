// Finance › Projections (14 Dec 2026, Toby: "these reports should be branded" + "the other companies
// reports should have their own brands"): which look a projection PDF has. PSG's own (PSG, the companies
// that bank through it, its Rentals & Crew and Apps spaces, and the whole group); every other company its
// own logo and colour from its company settings (else its Marketing brand's colour and cleared logo); a
// company with neither, a plain grey band with its own name. Pure parts: lib/projectionsBrandCore.ts.
import { readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { spaceTokens } from "@/lib/spaceTheme";
import { icSettings } from "@/lib/intercompany";
import { PSG_BRAND, brandKind, imageSize, plainBrand, spaceBrand, type PdfBrand, type PdfLogo } from "@/lib/projectionsBrandCore";

const MAX_LOGO = 400 * 1024; // a bigger logo would make every page heavy
const HEX = /^#[0-9a-f]{6}$/i;

function asLogo(bytes: Uint8Array | Buffer | null | undefined): PdfLogo | null {
  if (!bytes || !bytes.length || bytes.length > MAX_LOGO) return null;
  const s = imageSize(bytes);
  if (!s || !s.w || !s.h) return null;
  return { dataUrl: `data:image/${s.kind === "PNG" ? "png" : "jpeg"};base64,${Buffer.from(bytes).toString("base64")}`, w: s.w, h: s.h };
}

let psgLogo: PdfLogo | null | undefined;
async function psg(): Promise<PdfBrand> {
  // the small PSG logo (420 × 270) the emails use: the 2500px one would make each PDF megabytes
  if (psgLogo === undefined) psgLogo = asLogo(await readFile(path.join(process.cwd(), "public", "email", "psg-logo.png")).catch(() => null));
  return { ...PSG_BRAND, logo: psgLogo };
}

/** The look for a company's projection PDFs (null: the whole group, in PSG's). */
export async function projectionBrand(entityId: number | null): Promise<PdfBrand> {
  if (entityId == null) return psg();
  const e = await prisma.entity.findUnique({
    where: { id: entityId },
    select: { id: true, name: true, bankWithId: true, hasSpace: true, spaceKind: true, color: true, logoKey: true, logoData: true, logoMime: true },
  });
  if (!e) return psg();
  const psgId = (await icSettings()).psgEntityId ?? (await prisma.entity.findFirst({ where: { name: { startsWith: "Production Solutions" } }, select: { id: true }, orderBy: { id: "asc" } }))?.id ?? null;
  if (brandKind(e, psgId, { color: null, logo: false }) === "psg") return psg();
  // its own logo and colour, else its Marketing brand's
  const mb = (!e.color || !e.logoMime) ? await prisma.marketingBrand.findFirst({ where: { entityId: e.id, active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, color: true } }) : null;
  const color = e.color && HEX.test(e.color) ? e.color : mb?.color && HEX.test(mb.color) ? mb.color : null;
  let logo = e.logoMime ? asLogo(await loadFile(e.logoKey, e.logoData).catch(() => null)) : null;
  if (!logo && mb) {
    const a = await prisma.marketingAsset.findFirst({ where: { brandId: mb.id, kind: "logo", rights: "cleared", fileMime: { in: ["image/png", "image/jpeg"] } }, orderBy: { createdAt: "desc" }, select: { fileKey: true, fileData: true } });
    if (a) logo = asLogo(await loadFile(a.fileKey, a.fileData).catch(() => null));
  }
  if (brandKind(e, psgId, { color, logo: !!logo }) === "plain") return { ...plainBrand(e.name), logo: null };
  return { ...(color ? spaceBrand(e.name, spaceTokens(color)) : plainBrand(e.name)), logo };
}
