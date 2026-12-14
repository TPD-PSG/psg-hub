// The show's logo on a venue's rider link (stage 4): the Hub's own logo route needs a login.
import { readFile } from "fs/promises";
import { basename, extname, join } from "path";
import { prisma } from "@/lib/prisma";
import { TOKEN_RE } from "@/lib/riderServer";

const LOGO_DIR = process.env.NODE_ENV === "production" ? "/data/production-logos" : join(process.cwd(), "public", "production-logos");
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = TOKEN_RE.test(token) ? await prisma.riderVenue.findUnique({ where: { token }, select: { rider: { select: { production: { select: { logoUrl: true, archived: true } } } } } }) : null;
  const p = row?.rider.production;
  if (!p?.logoUrl || p.archived) return new Response("Not found", { status: 404 });
  const file = basename(p.logoUrl);
  const mime = MIME[extname(file).slice(1).toLowerCase()];
  if (!mime) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(join(LOGO_DIR, file));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
