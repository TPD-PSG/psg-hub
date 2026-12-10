// Recruitment stage 6 (10 Dec 2026): the Indeed job feed (free listings). Public: published, open jobs only.
import { indeedFeed } from "@/lib/recruitmentPool";

export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(await indeedFeed(), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
