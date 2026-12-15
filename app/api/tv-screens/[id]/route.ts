// My TV screens (stage 4): put up or take down a screen's announcement, or change its pages and timing.
// Admins and the people named on the screen; where it is, its look, link and money tick stay in Admin.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { officeOnlyPage } from "@/lib/tvScreenCore";
import { adminScreen, announceUntil, ANNOUNCE_MAX, pageList, screenFields, screenPerson } from "@/lib/tvScreen";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await screenPerson();
  if ("error" in p) return p.error;
  const id = Number((await params).id);
  const s = Number.isInteger(id) && id > 0 ? await prisma.tvScreen.findUnique({ where: { id } }) : null;
  if (!s || !s.active || !p.mayRun(s)) return NextResponse.json({ error: "That screen isn't one you look after" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (b.clear === true) Object.assign(data, { announcement: null, announcementUntil: null, announcementBy: null, announcementAt: null });
  else if ("announcement" in b) {
    const text = typeof b.announcement === "string" ? b.announcement.trim() : "";
    if (!text) return NextResponse.json({ error: "Type the announcement" }, { status: 400 });
    if (text.length > ANNOUNCE_MAX) return NextResponse.json({ error: `Keep it to ${ANNOUNCE_MAX} characters so it reads from across the room` }, { status: 400 });
    const now = new Date();
    const until = announceUntil(b.for, now);
    if (until === undefined) return NextResponse.json({ error: "Say how long it stays up" }, { status: 400 });
    Object.assign(data, { announcement: text, announcementUntil: until, announcementBy: p.name, announcementAt: now });
    // Make sure it shows: add the Announcements page, first in the order, if the screen doesn't have it
    const pages = pageList(s.pages, s.place, true);
    if (!pages.includes("announcements") && !("pages" in b)) data.pages = JSON.stringify(["announcements", ...pages]);
  }
  // Pages and timing only (and announcements must be one of the pages to show)
  // Office-only pages (Money, Apps) stay as an admin set them: someone who looks after a screen can keep or
  // drop them but not add them
  if (!p.admin && Array.isArray(b.pages)) {
    const had = pageList(s.pages, s.place, true);
    b.pages = b.pages.filter((k: unknown) => !officeOnlyPage(String(k)) || had.includes(k as never));
  }
  const f = screenFields(Object.fromEntries(["pages", "secondsPerPage", "dayStart", "dayEnd"].filter(k => k in b).map(k => [k, b[k]])), true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  Object.assign(data, f.data);
  const u = await prisma.tvScreen.update({ where: { id: s.id }, data });
  return NextResponse.json({ screen: { ...adminScreen(u), token: p.admin ? u.token : null } });
}
