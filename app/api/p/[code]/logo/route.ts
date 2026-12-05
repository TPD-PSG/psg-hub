// The show's logo on a meeting poll's no-login link (stage 3): only for a poll that belongs to a
// show with a logo, and only while its link is on. The Hub's own logo route needs a login.
import { readFile } from "fs/promises";
import { basename, extname, join } from "path";
import { loadPoll } from "@/lib/meetingPolls";
import { CODE_RE } from "@/lib/meetingPollsCore";

const LOGO_DIR = process.env.NODE_ENV === "production" ? "/data/production-logos" : join(process.cwd(), "public", "production-logos");
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const p = CODE_RE.test(code) ? await loadPoll({ code }) : null;
  const url = p?.linkOn ? p.production?.logoUrl : null;
  if (!url) return new Response("Not found", { status: 404 });
  const file = basename(url);
  const mime = MIME[extname(file).slice(1).toLowerCase()];
  if (!mime) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(join(LOGO_DIR, file));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
