// A release note's screenshot. No login, because the Monday email shows it in people's mail
// (the file names are long and random, and only release-note screenshots are kept here).
import { readFile } from "fs/promises";
import { join } from "path";
import { SHOT_DIR } from "@/lib/whatsNew";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const m = /^[a-f0-9]{32}\.(png|jpg|webp)$/.exec(file);
  if (!m) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(join(SHOT_DIR, file));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": MIME[m[1]], "Cache-Control": "public, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
