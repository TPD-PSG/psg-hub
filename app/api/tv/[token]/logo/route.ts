// The company logo on a TV screen (14 Dec 2026): the screen's token is the key.
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { validScreenToken } from "@/lib/tvScreen";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!validScreenToken(token)) return new Response("Not found", { status: 404 });
  const s = await prisma.tvScreen.findUnique({ where: { token }, select: { active: true, entityId: true } });
  if (!s?.active || !s.entityId) return new Response("Not found", { status: 404 });
  const e = await prisma.entity.findUnique({ where: { id: s.entityId }, select: { logoKey: true, logoData: true, logoMime: true } });
  if (!e?.logoMime) return new Response("Not found", { status: 404 });
  const bytes = await loadFile(e.logoKey, e.logoData).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  // ?h=160 or ?h=400: a copy near the size it shows at, because older TV browsers shrink a big logo badly
  // (19 Dec 2026). If it can't be resized (an SVG, or no image tool), the original is sent.
  const h = Number(new URL(req.url).searchParams.get("h"));
  if ((h === 160 || h === 400) && e.logoMime !== "image/svg+xml") {
    const small = await sized(bytes, h);
    if (small) return new Response(new Uint8Array(small), { headers: fileHeaders("image/png", "logo", { "Cache-Control": "public, max-age=3600" }) });
  }
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(e.logoMime, "logo", { "Cache-Control": "public, max-age=3600" }) });
}

const cache = new Map<string, Buffer>();
async function sized(bytes: Buffer | Uint8Array, h: number): Promise<Buffer | null> {
  const key = `${h}:${bytes.length}:${Buffer.from(bytes).subarray(0, 64).toString("base64")}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const sharp = (await import("sharp")).default;
    const out = await sharp(Buffer.from(bytes)).resize({ height: h, withoutEnlargement: true, kernel: "lanczos3" }).png().toBuffer();
    if (cache.size > 50) cache.clear();
    cache.set(key, out);
    return out;
  } catch (err) {
    console.error("[tv] logo resize", err);
    return null;
  }
}
