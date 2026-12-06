// Marketing asset library and image rights (6 Dec 2026). The rule the build pack sets: the bot (and
// anyone) can only put "cleared" assets on a post. A production owns its design, so its photos stay
// "awaiting client" until the production's Marketing sign-off is ticked.
import { prisma } from "@/lib/prisma";

export const RIGHTS = ["cleared", "awaiting_client", "not_for_use"] as const;
export const KINDS = ["photo", "logo", "video"] as const;
export const ASSET_TYPES: Record<string, string> = {
  "image/jpeg": "photo", "image/png": "photo", "image/webp": "photo", "image/gif": "photo", "image/heic": "photo", "image/heif": "photo",
  "image/svg+xml": "logo", "video/mp4": "video", "video/quicktime": "video", "video/webm": "video",
};
export const MAX_ASSET_BYTES = 100 * 1024 * 1024;

export const ASSET_SELECT = {
  id: true, title: true, kind: true, brandId: true, productionId: true, rights: true, rightsNote: true, needsCredit: true, creditLine: true,
  tags: true, fileName: true, fileMime: true, fileSize: true, createdAt: true,
  brand: { select: { id: true, name: true, color: true } },
  production: { select: { id: true, name: true, marketingSignedOffAt: true } },
  uploadedBy: { select: { id: true, name: true } },
} as const;

/** The rights an asset may be given: a production's photos can't be cleared before its sign-off. */
export async function allowedRights(productionId: number | null, wanted: string | null | undefined): Promise<{ rights: string } | { error: string }> {
  const signed = productionId ? !!(await prisma.production.findUnique({ where: { id: productionId }, select: { marketingSignedOffAt: true } }))?.marketingSignedOffAt : true;
  const w = wanted ?? (signed ? "cleared" : "awaiting_client");
  if (!RIGHTS.includes(w as (typeof RIGHTS)[number])) return { error: "Pick cleared, awaiting client or not for use" };
  if (w === "cleared" && !signed) return { error: "This production's client hasn't signed off its photos for marketing yet" };
  return { rights: w };
}

/** Any of these assets that may not go on a post (not cleared), by title. */
export async function unclearedAssets(ids: number[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await prisma.marketingAsset.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, rights: true } });
  const missing = ids.filter(id => !rows.some(r => r.id === id)).map(id => `#${id}`);
  return [...missing, ...rows.filter(r => r.rights !== "cleared").map(r => r.title)];
}

/** Tick or untick a production's Marketing sign-off; its photos follow. */
export async function setSignOff(productionId: number, on: boolean, userId: number) {
  await prisma.$transaction([
    prisma.production.update({ where: { id: productionId }, data: on ? { marketingSignedOffAt: new Date(), marketingSignedOffById: userId } : { marketingSignedOffAt: null, marketingSignedOffById: null } }),
    on
      ? prisma.marketingAsset.updateMany({ where: { productionId, rights: "awaiting_client" }, data: { rights: "cleared" } })
      : prisma.marketingAsset.updateMany({ where: { productionId, rights: "cleared" }, data: { rights: "awaiting_client" } }),
    prisma.marketingRightsRequest.updateMany({ where: { productionId, outcome: "waiting" }, data: { outcome: on ? "signed_off" : "waiting" } }),
  ]);
}

export function requestEmail(production: string, toName: string | null, photos: number, sender: string) {
  return {
    subject: `Using photos of ${production} in PSG's marketing`,
    body: `Hi ${toName?.split(" ")[0] || "there"},\n\nWe'd love to share ${photos ? `${photos} photo${photos === 1 ? "" : "s"}` : "photos"} of our work on ${production} on PSG's website and social media. As the design belongs to the production, we'd like your OK first, and we'll credit the designer wherever you'd like.\n\nCould you reply to let us know if that's fine, or if there's anything you'd rather we didn't use?\n\nThanks,\n${sender}\nProduction Solutions Group`,
  };
}
