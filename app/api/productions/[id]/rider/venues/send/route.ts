// Production riders stage 4 (14 Dec 2026): emailing one venue its rider. PSG staff only.
// GET ?stop=<tourStopId|show>: who it can go to (the venue's contacts, the show's contacts and PSG team,
// ticked if they had the last one), the version it goes out as, the link if there is one.
// POST { stop, linkOnly: true }: just make the venue's no-login link (to send it yourself).
// POST { stop, pdf, version, to: keys, extra: emails, message }: email the PDF the page made, with the link.
// The rider takes that version; the stop moves to "Rider released" on the Advancing board if it was in Triage.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { hubUrl } from "@/lib/recruitmentOffers";
import { readJson, releasedStatus, riderFilename } from "@/lib/riderCore";
import { newToken } from "@/lib/riderServer";

const sending = new Set<number>();
const RESEND_GAP_MS = 60_000; // a double click doesn't email everyone twice
const MAX_PDF = 12 * 1024 * 1024;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const clean = (e: string | null | undefined) => (e && EMAIL.test(e.trim()) ? e.trim().toLowerCase() : null);
type Person = { key: string; name: string; group: string; email: string | null };

/** The production, its rider and the picked venue (a tour stop, or "show" for a show that isn't touring). */
async function target(id: string, stopRaw: unknown) {
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return { error: access.error };
  if (access.role !== "admin" && access.role !== "member") return { error: NextResponse.json({ error: "Only PSG staff can send riders" }, { status: 403 }) };
  const productionId = Number(id);
  const prod = await prisma.production.findUnique({ where: { id: productionId }, select: { name: true, isTour: true, archived: true, venueId: true, venue: true, venueRef: { select: { name: true } }, rider: true } });
  if (!prod?.rider) return { error: NextResponse.json({ error: "This show has no rider yet" }, { status: 404 }) };
  if (prod.archived) return { error: NextResponse.json({ error: "This show is archived" }, { status: 409 }) };
  let tourStopId: number | null = null, venueId: number | null = prod.venueId, venueName = prod.venueRef?.name ?? prod.venue ?? "the venue";
  if (prod.isTour) {
    tourStopId = Number(stopRaw);
    const stop = Number.isInteger(tourStopId) ? await prisma.tourStop.findUnique({ where: { id: tourStopId }, select: { productionId: true, venueId: true, venue: { select: { name: true } } } }) : null;
    if (!stop || stop.productionId !== productionId) return { error: NextResponse.json({ error: "Pick a tour stop on this show" }, { status: 400 }) };
    venueId = stop.venueId; venueName = stop.venue.name;
  } else if (stopRaw !== "show") return { error: NextResponse.json({ error: "Pick the venue" }, { status: 400 }) };
  const rv = (await prisma.riderVenue.findFirst({ where: { riderId: prod.rider.id, tourStopId } }))
    ?? await prisma.riderVenue.create({ data: { riderId: prod.rider.id, tourStopId } });
  return { productionId, prod, rider: prod.rider, rv, tourStopId, venueId, venueName, access };
}

async function people(productionId: number, venueId: number | null): Promise<Person[]> {
  const [venueContacts, contacts, team] = await Promise.all([
    venueId ? prisma.venueContact.findMany({ where: { venueId }, select: { id: true, name: true, role: true, email: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    prisma.productionContact.findMany({ where: { productionId }, select: { id: true, name: true, company: true, role: true, email: true }, orderBy: [{ section: "asc" }, { sortOrder: "asc" }] }),
    prisma.productionTeam.findMany({ where: { productionId, user: { deactivatedAt: null } }, select: { user: { select: { id: true, name: true, email: true } } } }),
  ]);
  return [
    ...venueContacts.map(c => ({ key: `venue:${c.id}`, name: `${c.name}${c.role ? ` (${c.role})` : ""}`, group: "Venue", email: clean(c.email) })),
    ...contacts.map(c => ({ key: `contact:${c.id}`, name: `${c.name}${c.role || c.company ? ` (${[c.role, c.company].filter(Boolean).join(", ")})` : ""}`, group: "Show contacts", email: clean(c.email) })),
    ...team.map(t => ({ key: `user:${t.user.id}`, name: t.user.name, group: "PSG team", email: clean(t.user.email) })),
  ];
}

const versionOut = (r: { version: number; sentAt: Date | null; changedAt: Date | null }) => (r.sentAt && r.changedAt && r.changedAt > r.sentAt ? r.version + 1 : r.version);

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await target(id, new URL(req.url).searchParams.get("stop"));
  if ("error" in t) return t.error;
  const last = await prisma.riderSend.findFirst({ where: { riderVenueId: t.rv.id }, orderBy: { sentAt: "desc" }, select: { recipients: true } });
  const lastTo = new Set(readJson<{ email: string }[]>(last?.recipients, []).map(r => r.email));
  const list = await people(t.productionId, t.venueId);
  const known = new Set(list.map(p => p.email).filter(Boolean));
  const sends = await prisma.riderSend.findMany({ where: { riderVenueId: t.rv.id }, orderBy: { sentAt: "desc" }, take: 10, select: { version: true, sentAt: true, sentByName: true, recipients: true, failed: true } });
  return NextResponse.json({
    venueName: t.venueName, version: versionOut(t.rider), mailReady: mailConfigured(),
    link: t.rv.token ? hubUrl(`/rider/${t.rv.token}`) : null, viewedAt: t.rv.viewedAt,
    people: list.map(p => ({ key: p.key, name: p.name, group: p.group, hasEmail: !!p.email, ticked: !!p.email && (lastTo.size ? lastTo.has(p.email) : p.group === "Venue") })),
    extra: [...lastTo].filter(e => !known.has(e)),
    sends: sends.map(s => ({ version: s.version, sentAt: s.sentAt, sentByName: s.sentByName, count: readJson<unknown[]>(s.recipients, []).length, failed: readJson<unknown[]>(s.failed, []).length })),
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const t = await target(id, body?.stop);
  if ("error" in t) return t.error;
  const token = t.rv.token ?? newToken();
  if (!t.rv.token) await prisma.riderVenue.update({ where: { id: t.rv.id }, data: { token } });
  const link = hubUrl(`/rider/${token}`);
  if (body.linkOnly === true) return NextResponse.json({ link });

  const pdf = typeof body.pdf === "string" ? body.pdf.replace(/^data:application\/pdf;[^,]*,/, "") : "";
  if (!pdf || pdf.length > MAX_PDF || !/^[A-Za-z0-9+/]+=*$/.test(pdf) || !Buffer.from(pdf.slice(0, 16), "base64").toString("latin1").startsWith("%PDF")) {
    return NextResponse.json({ error: "The rider PDF didn't come through. Try again." }, { status: 400 });
  }
  const version = versionOut(t.rider);
  if (Number(body.version) !== version) return NextResponse.json({ error: "The rider changed while you were sending it. Try again." }, { status: 409 });

  const list = await people(t.productionId, t.venueId);
  const keys = new Set(Array.isArray(body.to) ? body.to.map(String) : []);
  const to: { name: string; email: string }[] = [];
  const seen = new Set<string>();
  for (const p of list) if (keys.has(p.key) && p.email && !seen.has(p.email)) { seen.add(p.email); to.push({ name: p.name.replace(/ \(.*\)$/, ""), email: p.email }); }
  const bad: string[] = [];
  for (const raw of Array.isArray(body.extra) ? body.extra.slice(0, 50) : []) {
    const e = String(raw).trim().toLowerCase();
    if (!e) continue;
    if (!EMAIL.test(e)) { bad.push(e); continue; }
    if (!seen.has(e)) { seen.add(e); to.push({ name: "", email: e }); }
  }
  if (bad.length) return NextResponse.json({ error: `These don't look like email addresses: ${bad.join(", ")}` }, { status: 400 });
  if (!to.length) return NextResponse.json({ error: "Pick at least one person with an email address" }, { status: 400 });
  if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up on this Hub, so the rider can't be sent. Download the PDF and copy the link instead." }, { status: 503 });
  const last = await prisma.riderSend.findFirst({ where: { riderVenueId: t.rv.id }, orderBy: { sentAt: "desc" }, select: { sentAt: true } });
  if (sending.has(t.rv.id) || (last && Date.now() - last.sentAt.getTime() < RESEND_GAP_MS)) return NextResponse.json({ error: "This rider has just been sent. Wait a minute before sending it again." }, { status: 409 });

  sending.add(t.rv.id);
  try {
    const session = await auth();
    const sentByName = (session?.user as { name?: string | null } | undefined)?.name ?? null;
    const subject = `Technical rider V${version}: ${t.prod.name} at ${t.venueName}`;
    const filename = riderFilename(t.prod.name, version, t.venueName);
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
    const again = !!t.rv.sentAt;
    const failed: { name: string; email: string; error: string }[] = [];
    for (const r of to) {
      const html = `<p>Hi${r.name ? ` ${esc(r.name.split(" ")[0])}` : ""},</p>
<p>${again ? "<strong>The technical rider has been updated.</strong> " : ""}Here's version ${version} of the technical rider for <strong>${esc(t.prod.name)}</strong> at ${esc(t.venueName)}.</p>
${message ? `<p>${esc(message).replace(/\n/g, "<br>")}</p>` : ""}<p>The rider is attached. You can also read it online, and tell us section by section if anything is a problem:<br><a href="${esc(link)}">${esc(link)}</a></p>
<p>Production Solutions Group</p>`;
      try {
        await sendEmail({ keep: { kind: "rider" }, to: r.email, subject, html, attachments: [{ name: filename, contentType: "application/pdf", base64: pdf }] });
      } catch (e) {
        failed.push({ name: r.name || r.email, email: r.email, error: e instanceof Error ? e.message.slice(0, 200) : String(e) });
      }
    }
    const delivered = to.filter(r => !failed.some(f => f.email === r.email));
    await prisma.riderSend.create({ data: { riderVenueId: t.rv.id, version, sentByName, recipients: JSON.stringify(delivered), failed: failed.length ? JSON.stringify(failed) : null } });
    if (delivered.length) {
      const now = new Date();
      await prisma.riderVenue.update({ where: { id: t.rv.id }, data: { sentAt: now, sentVersion: version } });
      await prisma.productionRider.update({ where: { id: t.rider.id }, data: { version, sentAt: now } });
      // The Advancing board: a stop still in Triage moves to "Rider released" (never back from further on)
      if (t.tourStopId) {
        const stop = await prisma.tourStop.findUnique({ where: { id: t.tourStopId }, select: { advancingStatus: true } });
        if (stop && releasedStatus(stop.advancingStatus) !== stop.advancingStatus) await prisma.tourStop.update({ where: { id: t.tourStopId }, data: { advancingStatus: "rider_released" } });
      } else {
        const p = await prisma.production.findUnique({ where: { id: t.productionId }, select: { advancingStatus: true } });
        if (p && releasedStatus(p.advancingStatus) !== p.advancingStatus) await prisma.production.update({ where: { id: t.productionId }, data: { advancingStatus: "rider_released" } });
      }
    }
    return NextResponse.json({ sent: delivered.length, failed, version, link });
  } finally {
    sending.delete(t.rv.id);
  }
}
