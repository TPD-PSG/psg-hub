// Phone apps stage 4 (9 Dec 2026): one show for a crew login who can see it. GET: venue info, the toolbox
// talk, H&S documents to sign, shared task lists. POST does one thing (each can be sent later with no signal):
//   { do: "sign", docId, version }                  read and signed an H&S document (this version)
//   { do: "toolbox", employer, position, signeeDate, signature, agreedBriefing, agreedSafety }
//   { do: "task", taskId, done }                     tick a task on a list shared with crew
//   { do: "incident", ...report, photos }            report an accident, near miss or incident on the show
import { NextResponse } from "next/server";
import { repeatIfDone } from "@/lib/taskRepeat";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";
import { showFor, showView } from "@/lib/showCrew";
import { readSignature } from "@/lib/showCrewCore";
import { createIncident, readPhotos, readReport } from "@/lib/incidents";
import { incidentRef } from "@/lib/incidentsCore";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const gone = () => NextResponse.json({ error: "You can't see this show in the app any more. Ask the PM." }, { status: 404 });

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const pid = Number((await params).id);
  if (!(await showFor(u.crew.id, pid))) return gone();
  return NextResponse.json(await showView(u.crew.id, pid));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const pid = Number((await params).id);
  const show = await showFor(u.crew.id, pid);
  if (!show) return gone();
  const b = await req.json().catch(() => ({}));

  if (b.do === "sign") {
    const doc = await prisma.hSDocument.findFirst({ where: { id: Number(b.docId), productionId: pid, crewSign: true }, select: { id: true, version: true, name: true } });
    if (!doc) return NextResponse.json({ error: "That document isn't one to sign any more" }, { status: 404 });
    if (Number(b.version) !== doc.version) return NextResponse.json({ error: `There's a newer version of ${doc.name}. Open it again, read it, then sign.` }, { status: 409 });
    await prisma.hSDocumentSign.upsert({
      where: { hsDocumentId_version_crewId: { hsDocumentId: doc.id, version: doc.version, crewId: u.crew.id } },
      create: { hsDocumentId: doc.id, version: doc.version, crewId: u.crew.id, name: u.crew.name },
      update: {},
    });
    return NextResponse.json({ ok: true });
  }

  if (b.do === "toolbox") {
    const signature = readSignature(b.signature);
    if (!signature) return NextResponse.json({ error: "Sign in the box" }, { status: 400 });
    if (!b.agreedBriefing || !b.agreedSafety) return NextResponse.json({ error: "Tick both to say you've had the briefing and will follow it" }, { status: 400 });
    const signeeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.signeeDate)) ? String(b.signeeDate) : londonToday();
    const p = await prisma.production.findUnique({ where: { id: pid }, select: { venue: true, venueRef: { select: { name: true } }, tourStops: { select: { id: true, venue: { select: { name: true } } } } } });
    const stop = b.tourStopId ? p?.tourStops.find(s => s.id === Number(b.tourStopId)) : null;
    if (b.tourStopId && !stop) return NextResponse.json({ error: "Not one of this show's venues" }, { status: 400 });
    // Sent twice from the queue: once is enough for the same day and venue
    const had = await prisma.toolboxTalkSignature.findFirst({ where: { productionId: pid, crewId: u.crew.id, signeeDate, tourStopId: stop?.id ?? null }, select: { id: true } });
    if (!had) await prisma.toolboxTalkSignature.create({
      data: {
        productionId: pid, tourStopId: stop?.id ?? null, venueName: stop?.venue.name ?? p?.venueRef?.name ?? p?.venue ?? null,
        signeeName: u.crew.name, signeeDate, employer: text(b.employer, 200) || null, position: text(b.position, 200) || null,
        signature, agreedBriefing: true, agreedSafety: true, crewId: u.crew.id,
      },
    });
    return NextResponse.json({ ok: true });
  }

  if (b.do === "task") {
    const t = await prisma.task.findFirst({ where: { id: Number(b.taskId), productionId: pid, taskList: { sharedWithCrew: true } }, select: { id: true, status: true } });
    if (!t) return NextResponse.json({ error: "That task isn't shared with crew any more" }, { status: 404 });
    const done = !!b.done;
    if (done !== (t.status === "done")) {
      await prisma.task.update({ where: { id: t.id }, data: done ? { status: "done", doneByName: u.crew.name, doneAt: new Date(), doneByCrewId: u.crew.id } : { status: "todo", doneByName: null, doneAt: null, doneByCrewId: null } });
      if (done) await repeatIfDone(t.id).catch(() => null); // a repeating task: the next one (14 Dec 2026)
    }
    return NextResponse.json({ ok: true });
  }

  if (b.do === "incident") {
    const r = readReport({ ...b, reporterName: text(b.reporterName, 120) || u.crew.name });
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    const ph = readPhotos(b.photos);
    if ("error" in ph) return NextResponse.json({ error: ph.error }, { status: 400 });
    const inc = await createIncident({ productionId: pid, entityId: null }, r.data, { userId: u.userId, viaQr: false }, ph.photos);
    return NextResponse.json({ ref: incidentRef(inc) }, { status: 201 });
  }

  return NextResponse.json({ error: "Not something the app can do here" }, { status: 400 });
}
