// A person's calendar feed for Outlook and phones (14 Dec 2026): no login, the secret in the link is
// the key. Read only; a switched-off link, or a person who has left, gets a 404.
import { allowUse } from "@/lib/rate-limit";
import { feedFor } from "@/lib/calendarFeed";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!allowUse(`calfeed:${token.slice(0, 16)}`, 60, 3_600_000)) return new Response("Too many requests", { status: 429 });
  const ics = await feedFor(token);
  if (!ics) return new Response("This calendar link has been switched off", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="psg-hub.ics"', "Cache-Control": "private, max-age=900", "X-Robots-Tag": "noindex" } });
}
