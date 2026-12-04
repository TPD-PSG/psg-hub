// Crew booking part 2 (5 Dec 2026): from a signed-off staffing coster into crewing.
// GET: each row that can be booked (not Contingency, working at least a day), its run of days, the
// standard pay for its position, and whether it's already been moved across (and how it's going).
// POST { moves: [...] }: each row is booked via PSG (a crew job for the whole run, offered to the
// row's person or a shortlist), via a named company, or direct with the producer (straight on to
// the production's crew list by name, tagged, with no offer and no PSG pay). Names typed on the
// coster are added to the crew list first. Only once it's signed off.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { costerFor, parseContent } from "@/lib/staffingCosterServer";
import { bookableRows, cleanMove, runSpan, runTotal, type Move } from "@/lib/crewRun";
import { payRateFor } from "@/lib/crewBooking";
import { newToken, tellCrew, JOB_INCLUDE } from "@/lib/crewOffers";

export const dynamic = "force-dynamic";

async function state(costerId: number, productionId: number, content: ReturnType<typeof parseContent>) {
  const rows = bookableRows(content);
  const [jobs, bookings, rates] = await Promise.all([
    prisma.crewJob.findMany({ where: { costerId }, select: { id: true, costerRowId: true, payRate: true, offers: { select: { status: true, crew: { select: { name: true } } } } } }),
    prisma.productionCrew.findMany({ where: { costerId, crewOffer: { is: null } }, select: { id: true, costerRowId: true, bookedVia: true, viaCompany: true, crew: { select: { name: true } } } }),
    prisma.crewPayRate.findMany({ select: { position: true, dayRate: true } }),
  ]);
  const ids = [...new Set(rows.map(r => r.row.crewId).filter((x): x is number => !!x))];
  const crew = new Map((ids.length ? await prisma.crew.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, phone: true } }) : []).map(c => [c.id, c]));
  return {
    productionId,
    rows: rows.map(({ row, department, run }) => {
      const job = jobs.find(j => j.costerRowId === row.id);
      const pc = bookings.find(b => b.costerRowId === row.id);
      const person = row.crewId ? crew.get(row.crewId) : null;
      return {
        rowId: row.id, department, position: row.position, crewId: row.crewId, name: person?.name ?? row.name, onCrewList: !!person, hasContact: !!(person?.email || person?.phone),
        run, days: runTotal(run), span: runSpan(run), standardPay: payRateFor(row.position, rates),
        moved: job ? { kind: "job" as const, jobId: job.id, payRate: job.payRate, booked: job.offers.filter(o => o.status === "booked").map(o => o.crew.name), asked: job.offers.length, available: job.offers.filter(o => o.status === "available").length }
          : pc ? { kind: "crew" as const, bookedVia: pc.bookedVia, viaCompany: pc.viaCompany, name: pc.crew.name } : null,
      };
    }),
  };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  return NextResponse.json({ status: r.coster.status, ...(await state(r.coster.id, r.coster.productionId, parseContent(r.coster.content))) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  const c = r.coster;
  if (c.status !== "signed_off") return NextResponse.json({ error: "Book crew from a coster once it's signed off" }, { status: 409 });
  const content = parseContent(c.content);
  const b = await req.json().catch(() => ({}));
  const raw = Array.isArray(b.moves) ? (b.moves as Record<string, unknown>[]) : [];
  if (!raw.length) return NextResponse.json({ error: "Pick the rows to move across" }, { status: 400 });
  if (raw.length > 200) return NextResponse.json({ error: "Up to 200 rows at a time" }, { status: 400 });

  // Check everything before changing anything
  const bookable = new Map(bookableRows(content).map(x => [x.row.id, x]));
  const now = await state(c.id, c.productionId, content);
  const moves: (Move & { item: NonNullable<ReturnType<typeof bookable.get>> })[] = [];
  for (const m of raw) {
    const item = bookable.get(String(m?.rowId ?? ""));
    if (!item) return NextResponse.json({ error: "A row isn't on this coster, is Contingency, or has no days" }, { status: 400 });
    if (moves.some(x => x.rowId === item.row.id)) return NextResponse.json({ error: `${item.row.position} is in the list twice` }, { status: 400 });
    if (now.rows.find(x => x.rowId === item.row.id)?.moved) return NextResponse.json({ error: `${item.row.position}${item.row.name ? ` (${item.row.name})` : ""} has already been moved across` }, { status: 409 });
    const f = cleanMove(m, item.row);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    moves.push({ ...f.data, item });
  }
  const shortlist = [...new Set(moves.flatMap(m => m.crewIds))];
  const named = [...new Set(moves.map(m => m.item.row.crewId).filter((x): x is number => !!x))];
  const known = await prisma.crew.findMany({ where: { id: { in: [...shortlist, ...named] } }, select: { id: true, name: true, email: true } });
  if (known.length !== new Set([...shortlist, ...named]).size) return NextResponse.json({ error: "Someone picked isn't on the crew list" }, { status: 400 });
  const byId = new Map(known.map(k => [k.id, k]));

  const done: { rowId: string; position: string; kind: "job" | "crew"; asked: number; emailed: number; links: { name: string; link: string; emailed: string | null }[] }[] = [];
  for (const m of moves) {
    const { row, run } = m.item;
    // A name typed on the coster goes on the crew list first (the same person if their email's already there)
    let personId = row.crewId;
    if (!personId && m.newCrew) {
      const same = m.newCrew.email ? await prisma.crew.findFirst({ where: { email: m.newCrew.email }, select: { id: true } }) : null;
      personId = same?.id ?? (await prisma.crew.create({ data: { name: m.newCrew.name, discipline: row.position || "Crew", email: m.newCrew.email, phone: m.newCrew.phone, notes: `Added from the staffing coster "${c.name}"` } })).id;
    }
    const span = runSpan(run);
    if (m.via === "psg") {
      const job = await prisma.crewJob.create({
        data: {
          productionId: c.productionId, role: row.position || "Crew", date: span ? new Date(`${span.first}T00:00:00Z`) : new Date(new Date().toISOString().slice(0, 10)),
          callTime: m.callTime, location: m.location, notes: m.notes, places: 1, payRate: m.payRate, payUnit: "day",
          costerId: c.id, costerRowId: row.id, runDays: JSON.stringify(run), createdById: r.user.userId,
        },
        include: JOB_INCLUDE,
      });
      const ask = personId ? [personId] : m.crewIds;
      const links: { name: string; link: string; emailed: string | null }[] = [];
      for (const id of ask) {
        const person = byId.get(id) ?? (await prisma.crew.findUnique({ where: { id }, select: { id: true, name: true, email: true } }))!;
        const offer = await prisma.crewOffer.create({ data: { jobId: job.id, crewId: id, token: newToken() } });
        const emailed = await tellCrew("offer", { token: offer.token, crew: person }, job).catch(() => null);
        if (emailed) await prisma.crewOffer.update({ where: { id: offer.id }, data: { emailedTo: emailed } });
        links.push({ name: person.name, link: `/crew-offer/${offer.token}`, emailed });
      }
      done.push({ rowId: row.id, position: row.position, kind: "job", asked: links.length, emailed: links.filter(l => l.emailed).length, links });
    } else {
      await prisma.productionCrew.create({
        data: {
          productionId: c.productionId, crewId: personId!, role: row.position || null, bookedVia: m.via, viaCompany: m.viaCompany, dayRate: null,
          startDate: span ? new Date(`${span.first}T00:00:00Z`) : null, endDate: span ? new Date(`${span.last}T00:00:00Z`) : null,
          notes: m.notes ?? `From the staffing coster "${c.name}"`, costerId: c.id, costerRowId: row.id, runDays: JSON.stringify(run),
        },
      });
      done.push({ rowId: row.id, position: row.position, kind: "crew", asked: 0, emailed: 0, links: [] });
    }
  }
  return NextResponse.json({ done, ...(await state(c.id, c.productionId, content)) }, { status: 201 });
}
