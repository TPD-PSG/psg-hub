// One hire: its lines and what it's short of. Confirming checks the kit is free over its dates.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { saveVersion } from "@/lib/rentalQuoteVersions";
import { crewLinesToJobs } from "@/lib/crewOffers";
import { bookingForHire, cancelBookingsForHire, syncBookingsFromHire } from "@/lib/crewPlans";
import { runCrewJobStatuses } from "@/lib/crewJobStatus";
import { flagFeesOnConfirm } from "@/lib/financeFlags";
import { hireFields, HIRE_INCLUDE, shortFor, holdsKit, hireOut, sectionsFor, datedFor, writeContents } from "@/lib/rentalHires";

const load = (id: number) => prisma.rentalHire.findUnique({ where: { id }, select: { id: true, entityId: true, status: true, outDate: true, returnDate: true } });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = await load(parseInt((await params).id));
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  return NextResponse.json(await hireOut((await prisma.rentalHire.findUnique({ where: { id: h.id }, include: HIRE_INCLUDE }))!));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = await load(parseInt((await params).id));
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const f = await hireFields(b, h.entityId, false, h);
  if ("error" in f) return bad(f.error!);
  if (["returned", "cancelled"].includes(h.status) && f.lines) return bad("This hire is closed; reopen it as a quote to change its kit");
  if (b.quoteSent === false) f.data.quoteSentAt = null; // (sending is kept as a quote version, below)
  const status = (f.data.status as string | undefined) ?? h.status;
  // Leaving "out" while units are still out would strand them: check them in (or mark them missing) first
  if (h.status === "out" && status !== "out") {
    const still = await prisma.rentalHireUnit.count({ where: { hireId: h.id, backAt: null } });
    if (still) return bad(`${still} unit${still === 1 ? " is" : "s are"} still out on this hire. Check ${still === 1 ? "it" : "them"} in on Warehouse, or mark ${still === 1 ? "it" : "them"} missing, first.`, 409);
  }
  // Holding kit (confirming, or changing a confirmed hire) needs it free, unless they'll sub-hire the rest
  // (Kit in an event-quote section with its own dates is checked for those days only)
  if (holdsKit(status)) {
    const lines = f.lines ?? (await prisma.rentalHireLine.findMany({ where: { hireId: h.id }, select: { productId: true, quantity: true, sectionId: true } }));
    const secs = await sectionsFor(h.id, f.sections);
    const short = await shortFor(h.entityId, { id: h.id, outDate: f.outDate, returnDate: f.returnDate, lines: datedFor({ outDate: f.outDate, returnDate: f.returnDate }, secs, lines) });
    if (short.length && b.allowShort !== true) return NextResponse.json({ error: `Not enough free: ${short.map(s => `${s.name} (${s.free} free, ${s.wanted} wanted)`).join("; ")}`, shortages: short }, { status: 409 });
  }
  // Sections kept within the hire's dates when only the hire's dates change
  if (!f.sections && ("outDate" in f.data || "returnDate" in f.data)) {
    const outside = (await sectionsFor(h.id, null)).find(s => s.outDate && s.returnDate && (s.outDate < f.outDate || s.returnDate > f.returnDate));
    if (outside) return bad(`${outside.name} has its own dates outside the new hire dates: change them too`);
  }
  await prisma.rentalHire.update({ where: { id: h.id }, data: f.data });
  await writeContents(h.id, f);
  // Confirmed (or out): the quote's crew lines become crew jobs to fill
  const crewMade = holdsKit(status) ? await crewLinesToJobs(h.id, a.user.userId) : 0;
  // Just confirmed: its crew lines also start a booking in Crew › Bookings, at Quote (8 Dec 2026), or the
  // booking it was sent to early is brought up to date and set to Confirmed (11 Dec 2026)
  let bookingId: number | null = null, bookingConfirmed = false, fees = "no";
  if (holdsKit(status) && !holdsKit(h.status)) {
    const r = await bookingForHire(h.id, a.user.userId).catch(() => null);
    bookingId = r?.id ?? null; bookingConfirmed = !!r?.confirmed;
    // A client who pays before the job: the fees go to Finance to invoice now (12 Dec 2026)
    fees = await flagFeesOnConfirm(h.id, a.user.userId).catch(() => "That didn't reach Finance: press Flag fees to invoice");
  } else if (status === "cancelled" && h.status !== "cancelled") await cancelBookingsForHire(h.id, a.user.userId);
  else if (status !== "cancelled") await syncBookingsFromHire(h.id, a.user.userId).catch(() => null); // the booking follows the quote
  // A crew job confirmed on or after its first day goes straight to Out (or Returned once it's over) (12 Dec 2026)
  if (holdsKit(status)) await runCrewJobStatuses({ hireId: h.id }).catch(() => null);
  if (b.quoteSent === true) await saveVersion(h.id, a.user.userId, { sent: true }); // marked as sent: kept as a quote version
  // A cancelled hire isn't invoiced or paid: its open Finance flags are withdrawn (done ones stay)
  if (status === "cancelled" && h.status !== "cancelled") await prisma.financeFlag.deleteMany({ where: { hireId: h.id, status: "open" } });
  return NextResponse.json({ ...(await hireOut((await prisma.rentalHire.findUnique({ where: { id: h.id }, include: HIRE_INCLUDE }))!)), crewMade, bookingId, bookingConfirmed, fees });
}

/** Only quotes and cancelled hires can be deleted; anything that went out stays on record. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = await load(parseInt((await params).id));
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  if (!["quote", "cancelled"].includes(h.status)) return bad("Cancel the hire instead: confirmed and returned hires stay on record");
  if (await prisma.rentalHire.count({ where: { id: h.id, invoiceId: { not: null } } })) return bad("This hire has an invoice in Finance, so it stays on record");
  if (await prisma.financeFlag.count({ where: { hireId: h.id, status: "done" } })) return bad("Finance has invoiced or paid something on this hire, so it stays on record");
  await prisma.rentalHire.delete({ where: { id: h.id } });
  return NextResponse.json({ deleted: true });
}
