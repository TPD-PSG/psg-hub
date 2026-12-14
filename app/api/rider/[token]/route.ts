// Production riders stage 4 (14 Dec 2026): a venue's rider on its no-login link (the random token is the
// key). GET: the rider as that venue gets it, with its pictures. Stops working when the show is archived.
// Stage 5: POST { sectionId, status: ok | problem | note, text, name }: the venue answers one section.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { RiderInputError, cleanReply, latestReplies } from "@/lib/riderCore";
import { TOKEN_RE, venueRider } from "@/lib/riderServer";
import { listPictures } from "@/lib/riderPictures";

const gone = () => NextResponse.json({ error: "This rider link isn't working any more. Please ask the production team for the latest rider." }, { status: 404 });

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return gone();
  const row = await prisma.riderVenue.findUnique({ where: { token }, select: { id: true, viewedAt: true } });
  if (!row) return gone();
  const v = await venueRider(row.id);
  if (!v || v.production.archived) return gone();
  // When the venue last opened it (at most once an hour, so a busy page doesn't write every time)
  if (!row.viewedAt || Date.now() - row.viewedAt.getTime() > 3_600_000) await prisma.riderVenue.update({ where: { id: row.id }, data: { viewedAt: new Date() } });
  // Pictures under the sections the venue sees, fetched through this link
  const shown = new Set(v.rider.sections.filter(s => !s.hidden).map(s => s.id));
  const pictures = (await listPictures(v.rv.riderId, pid => `/api/rider/${token}/pictures/${pid}`)).filter(p => shown.has(p.sectionId));
  return NextResponse.json({
    productionName: v.production.name, pictures, hasLogo: !!v.production.logoUrl, venueName: v.venueName,
    version: v.rv.sentVersion ?? v.nextVersion, rider: v.rider, venueNotes: v.venueNotes, contacts: v.contacts, needs: v.needs,
    replies: await replies(row.id),
  }, { headers: { "Cache-Control": "no-store" } });
}

async function replies(riderVenueId: number) {
  const rows = await prisma.riderReply.findMany({ where: { riderVenueId }, select: { sectionId: true, status: true, text: true, name: true, version: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  return latestReplies(rows);
}

const DAY_LIMIT = 200; // answers a link takes in a day: plenty for a venue, not for someone filling the table

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return gone();
  const row = await prisma.riderVenue.findUnique({ where: { token }, select: { id: true } });
  if (!row) return gone();
  const v = await venueRider(row.id);
  if (!v || v.production.archived) return gone();
  let input;
  try { input = cleanReply(await req.json().catch(() => null), v.rider.sections.filter(s => !s.hidden).map(s => s.id)); } catch (e) {
    if (e instanceof RiderInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const today = await prisma.riderReply.count({ where: { riderVenueId: row.id, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
  if (today >= DAY_LIMIT) return NextResponse.json({ error: "That's a lot of answers today. Please email the production team instead." }, { status: 429 });
  await prisma.riderReply.create({ data: { riderVenueId: row.id, ...input, version: v.rv.sentVersion ?? v.nextVersion } });
  return NextResponse.json({ replies: await replies(row.id) });
}
