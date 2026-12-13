// Finance › Projections (14 Dec 2026): which look a projection PDF has — a company with its own space in
// the Hub (The Workshop Stoke) prints in its colours with its logo; everything else, and the whole group,
// in PSG's. Pure parts: lib/projectionsBrandCore.ts.
import { readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { spaceTokens } from "@/lib/spaceTheme";
import { PSG_BRAND, imageSize, spaceBrand, type PdfBrand, type PdfLogo } from "@/lib/projectionsBrandCore";

const MAX_LOGO = 400 * 1024; // a bigger logo would make every page heavy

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
  const e = await prisma.entity.findUnique({ where: { id: entityId }, select: { name: true, hasSpace: true, slug: true, color: true, logoKey: true, logoData: true, logoMime: true, spaceKind: true } });
  // PSG's own spaces (Rentals & Crew, Apps) print in PSG's look, as their pages do
  if (!e?.hasSpace || !e.slug || !e.color || (e.spaceKind ?? "workshop") !== "workshop") return psg();
  const bytes = e.logoMime ? await loadFile(e.logoKey, e.logoData).catch(() => null) : null;
  return { ...spaceBrand(e.name, spaceTokens(e.color)), logo: asLogo(bytes) };
}
