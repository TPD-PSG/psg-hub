// Hub Settings → Phone app switch-over (phone apps stage 10, 11 Dec 2026). Admins only. GET the store
// links, the web crew app's dates and who has which app; PUT { links?, dates? } to save; POST
// { userIds?: number[] } sends "Get the app" to those people, or to everyone who still needs it.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { checkDates, checkLinks } from "@/lib/appSwitchoverCore";
import { saveDates, saveLinks, sendInvites, status } from "@/lib/appSwitchover";

export const dynamic = "force-dynamic";

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  return null;
}

export async function GET() {
  return (await admin()) ?? NextResponse.json(await status());
}

export async function PUT(req: Request) {
  const no = await admin();
  if (no) return no;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if ("links" in b) {
    const l = checkLinks(b.links);
    if ("error" in l) return NextResponse.json({ error: l.error }, { status: 400 });
    await saveLinks(l.links);
  }
  if ("dates" in b) {
    const d = checkDates(b.dates);
    if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
    await saveDates(d.dates);
  }
  return NextResponse.json(await status());
}

export async function POST(req: Request) {
  const no = await admin();
  if (no) return no;
  const b = await req.json().catch(() => ({})) as { userIds?: unknown };
  const ids = Array.isArray(b.userIds) ? b.userIds.map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 2000) : undefined;
  if (ids && !ids.length) return NextResponse.json({ error: "Nobody picked" }, { status: 400 });
  const sent = await sendInvites(ids);
  return NextResponse.json({ sent, ...(await status()) });
}
