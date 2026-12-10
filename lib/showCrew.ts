// Phone apps stage 4 (9 Dec 2026): freelancers on a show. Who can see a show in the app (asked when a
// freelancer accepts a place on the show's crew booking, or added by hand), and what they see: venue info,
// the CDM toolbox talk, H&S documents to read and sign, task lists shared with crew, and incident reports.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { accessEndsOn, accessOpen, getOutOf, metres, stopNow } from "@/lib/showCrewCore";
import { londonToday } from "@/lib/today";

const today = () => londonToday();
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const BOOKED = ["confirmed", "sheet_sent", "times_confirmed"];

const SHOW_DATES = { endDate: true, startDate: true, tourStops: { select: { endDate: true } } } as const;

/**
 * A freelancer with a login accepted a place on a show's crew booking: ask the PM whether they can see the
 * show in the app. Once only per person and show; an answer already given stands.
 */
export async function askShowAccess(planId: number, pick: { crew: { id: number; name: string; workerType: string; userId: number | null } | null }) {
  const c = pick.crew;
  if (!c || c.workerType !== "freelancer" || !c.userId) return null;
  const plan = await prisma.crewPlan.findUnique({ where: { id: planId }, select: { productionId: true, pmId: true, createdById: true, production: { select: { name: true, archived: true } } } });
  if (!plan?.productionId || !plan.production || plan.production.archived) return null;
  const had = await prisma.showCrewAccess.findUnique({ where: { productionId_crewId: { productionId: plan.productionId, crewId: c.id } }, select: { id: true } });
  if (had) return null;
  const row = await prisma.showCrewAccess.create({ data: { productionId: plan.productionId, crewId: c.id, status: "asked", source: "booking" } });
  const to = plan.pmId ?? plan.createdById;
  if (to) await notify([to], { kind: "show_access_ask", title: `Give ${c.name} access to ${plan.production.name} in the app?`, body: "They've accepted a place on the crew. Give access or say not this time.", link: `/productions/${plan.productionId}?section=crew#crew-app` }).catch(() => null);
  return row;
}

/** Shows this crew login can see today, soonest get-out first. */
export async function myShows(crewId: number) {
  const rows = await prisma.showCrewAccess.findMany({
    where: { crewId, status: "given", production: { archived: false } },
    select: { production: { select: { id: true, name: true, venue: true, isTour: true, venueRef: { select: { name: true, city: true } }, ...SHOW_DATES, tourStops: { select: { endDate: true, startDate: true, loadInDate: true, venue: { select: { name: true, city: true } } } } } } },
  });
  const t = today();
  const out = [];
  for (const { production: p } of rows) {
    const endsOn = accessEndsOn(getOutOf(p));
    if (!accessOpen("given", endsOn, t)) continue;
    const stop = p.isTour ? stopNow(p.tourStops, t) : null;
    const where = stop ? `${stop.venue.name}${stop.venue.city ? `, ${stop.venue.city}` : ""}` : p.venueRef ? `${p.venueRef.name}${p.venueRef.city ? `, ${p.venueRef.city}` : ""}` : p.venue;
    out.push({ id: p.id, name: p.name, where, isTour: p.isTour, first: day(p.startDate), last: getOutOf(p), endsOn, toDo: await toDoCount(crewId, p.id) });
  }
  return out.sort((a, b) => (a.first ?? "9").localeCompare(b.first ?? "9"));
}

/** The show, if this crew login can see it today. */
export async function showFor(crewId: number, productionId: number) {
  if (!Number.isInteger(productionId)) return null;
  const a = await prisma.showCrewAccess.findUnique({
    where: { productionId_crewId: { productionId, crewId } },
    select: { status: true, production: { select: { id: true, archived: true, ...SHOW_DATES } } },
  });
  if (!a || a.production.archived || !accessOpen(a.status, accessEndsOn(getOutOf(a.production)), today())) return null;
  return a.production;
}

/** H&S documents on the show they must read and sign (each version once). */
async function signDocs(productionId: number, crewId: number) {
  const docs = await prisma.hSDocument.findMany({
    where: { productionId, crewSign: true },
    select: { id: true, name: true, mime: true, version: true, versionAt: true, createdAt: true, tourStopId: true, signs: { where: { crewId }, select: { version: true, signedAt: true } } },
    orderBy: { name: "asc" },
  });
  return docs.map(d => {
    const mine = d.signs.find(s => s.version === d.version);
    return { id: d.id, name: d.name, mime: d.mime, version: d.version, tourStopId: d.tourStopId, signedAt: mine?.signedAt ?? null, signedOlder: !mine && d.signs.length > 0 };
  });
}

/** How many things wait for them on a show: H&S documents to sign, the toolbox talk, shared tasks not done. */
async function toDoCount(crewId: number, productionId: number) {
  const [docs, talk, tasks] = await Promise.all([
    signDocs(productionId, crewId),
    prisma.toolboxTalkSignature.count({ where: { productionId, crewId } }),
    prisma.task.count({ where: { productionId, taskList: { sharedWithCrew: true }, status: { not: "done" } } }),
  ]);
  return docs.filter(d => !d.signedAt).length + (talk ? 0 : 1) + tasks;
}

type VenueRow = NonNullable<Awaited<ReturnType<typeof loadVenue>>>;
const loadVenue = (id: number) => prisma.venue.findUnique({
  where: { id },
  select: {
    id: true, name: true, address: true, city: true, postcode: true, phone: true, techNotes: true,
    detail: true, dropOff: true,
    contacts: { select: { name: true, role: true, phone: true, email: true }, orderBy: { name: "asc" } },
    documents: { select: { id: true, name: true, mime: true, kind: true } },
  },
});

/** What crew see about a venue: getting there, getting in, the stage, emergency info, contacts. No costs. */
function venueView(v: VenueRow, chosenDocs: Set<number>) {
  const d = v.detail, o = v.dropOff;
  const pairs = (rows: [string, string | null | undefined][]) => rows.filter((r): r is [string, string] => !!r[1]).map(([label, value]) => ({ label, value }));
  const yes = (b: boolean | null | undefined, y: string, n: string) => (b == null ? null : b ? y : n);
  return {
    id: v.id, name: v.name,
    address: [v.address, v.city, v.postcode].filter(Boolean).join(", ") || null,
    phone: v.phone,
    stageDoor: d?.stageDoorAddress ?? null, stageDoorPhone: d?.stageDoorPhone ?? null,
    access: pairs([
      ["Get-in address", [o?.loadingAddress, o?.loadingPostcode].filter(Boolean).join(", ") || null],
      ["what3words", o?.what3words],
      ["Access times", o?.accessTimes],
      ["Curfew", o?.curfew],
      ["Biggest vehicle", o?.maxVehicle],
      ["Height limit", metres(o?.heightLimitMm)],
      ["Dock", o?.dockNotes],
      ["Unloading", o?.unloadingNotes],
      ["Forklift on site", yes(o?.forkliftOnSite, "Yes", "No")],
      ["Get-in door", o?.doorWidthMm && o?.doorHeightMm ? `${metres(o.doorWidthMm)} wide × ${metres(o.doorHeightMm)} high` : null],
      ["Push to stage", metres(o?.pushDistanceMm)],
      ["Low emission zone", o?.emissionZone],
      ["Permits", o?.permits],
      ["Getting there", d?.accessRoutes],
      ["Nearest station", d?.nearestStation],
    ]),
    parking: [o?.parkingNotes, d?.companyParking].filter(Boolean).join("\n") || null,
    technical: pairs([
      ["Stage", d?.stageType ? d.stageType.replace(/_/g, " ") : null],
      ["Stage width × depth", d?.stageWidthMm && d?.stageDepthMm ? `${metres(d.stageWidthMm)} × ${metres(d.stageDepthMm)}` : null],
      ["Proscenium", d?.prosWidthMm && d?.prosHeightMm ? `${metres(d.prosWidthMm)} wide × ${metres(d.prosHeightMm)} high` : null],
      ["Wings", d?.wingLeftMm || d?.wingRightMm ? `left ${metres(d?.wingLeftMm) ?? "?"}, right ${metres(d?.wingRightMm) ?? "?"}` : null],
      ["Grid height", metres(d?.gridHeightMm)],
      ["Rake", d?.rake == null ? null : d.rake ? (d.rakeRatio ? `Yes, ${d.rakeRatio}` : "Yes") : "Flat"],
      ["Floor", d?.floorSurface],
      ["Screwing into the floor", yes(d?.floorScrewOk, "Allowed", "Not allowed")],
      ["Flying", d?.flyingSystem ? `${d.flyingSystem}${d.flyBars ? `, ${d.flyBars} bars` : ""}${d.flyBarLimitKg ? `, ${d.flyBarLimitKg} kg each` : ""}` : null],
      ["Power", d?.power],
      ["Wi-Fi", d?.wifi],
      ["Notes", v.techNotes],
    ]),
    emergency: pairs([
      ["First aid", d?.firstAid],
      ["Fire exits", d?.fireExits],
      ["Evacuation", d?.evacuation],
      ["Venue rules", d?.venueRules],
    ]),
    contacts: v.contacts,
    documents: v.documents.filter(x => chosenDocs.has(x.id)).map(x => ({ id: x.id, name: x.name, mime: x.mime, kind: x.kind })),
  };
}

/** Everything a crew login sees on a show they have access to. */
export async function showView(crewId: number, productionId: number) {
  const p = await prisma.production.findUnique({
    where: { id: productionId },
    select: {
      id: true, name: true, isTour: true, venue: true, venueId: true, startDate: true, endDate: true, productionManager: true,
      entity: { select: { name: true, phone: true } },
      tourStops: { select: { id: true, venueId: true, loadInDate: true, startDate: true, endDate: true }, orderBy: { stopNumber: "asc" } },
      crewVenueDocs: { select: { venueDocumentId: true } },
    },
  });
  if (!p) return null;
  const t = today();
  const chosen = new Set(p.crewVenueDocs.map(x => x.venueDocumentId));
  const now = p.isTour ? stopNow(p.tourStops, t) : null;
  const venueIds = p.isTour ? [...new Set(p.tourStops.map(s => s.venueId))] : p.venueId ? [p.venueId] : [];
  const venues = (await Promise.all(venueIds.map(loadVenue))).filter((v): v is VenueRow => !!v).map(v => {
    const stops = p.tourStops.filter(s => s.venueId === v.id);
    return { ...venueView(v, chosen), stops: stops.map(s => ({ id: s.id, from: day(s.loadInDate) ?? day(s.startDate), to: day(s.endDate) })), now: !!now && now.venueId === v.id };
  });
  if (p.isTour) venues.sort((a, b) => (a.stops[0]?.from ?? "9").localeCompare(b.stops[0]?.from ?? "9"));
  const [docs, talks, lists] = await Promise.all([
    signDocs(productionId, crewId),
    prisma.toolboxTalkSignature.findMany({ where: { productionId, crewId }, select: { tourStopId: true, venueName: true, signeeDate: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
    prisma.taskList.findMany({
      where: { productionId, sharedWithCrew: true },
      select: { id: true, name: true, tasks: { select: { id: true, title: true, description: true, status: true, dueDate: true, doneByName: true, doneAt: true }, orderBy: [{ status: "asc" }, { dueDate: "asc" }, { id: "asc" }] } },
      orderBy: { position: "asc" },
    }),
  ]);
  const getOut = getOutOf({ endDate: p.endDate, tourStops: p.tourStops });
  const talkStop = now?.id ?? null;
  return {
    id: p.id, name: p.name, isTour: p.isTour, first: day(p.startDate), last: getOut, endsOn: accessEndsOn(getOut),
    pm: p.productionManager, company: p.entity?.name ?? "Production Solutions Group", phone: p.entity?.phone ?? null,
    venueText: venues.length ? null : p.venue,
    venues,
    toolbox: {
      stopId: talkStop,
      venueName: venues.find(v => v.now)?.name ?? venues[0]?.name ?? p.venue ?? null,
      // On a tour, the talk is per venue: signed at this venue already?
      signedAt: (p.isTour ? talks.find(x => x.tourStopId === talkStop) : talks[0])?.createdAt ?? null,
      history: talks.map(x => ({ venueName: x.venueName, date: x.signeeDate })),
    },
    documents: docs,
    lists: lists.map(l => ({ id: l.id, name: l.name, tasks: l.tasks.map(x => ({ ...x, dueDate: day(x.dueDate), done: x.status === "done" })) })),
  };
}

/** The PM's view on the show's Crew tab: who can see it, who's waiting, and who could be added. */
export async function pmAccessView(productionId: number) {
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { id: true, venueId: true, isTour: true, ...SHOW_DATES, tourStops: { select: { endDate: true, venueId: true } }, crewVenueDocs: { select: { venueDocumentId: true } } } });
  if (!p) return null;
  const endsOn = accessEndsOn(getOutOf(p));
  const rows = await prisma.showCrewAccess.findMany({ where: { productionId }, select: { id: true, status: true, source: true, askedAt: true, decidedAt: true, decidedById: true, crew: { select: { id: true, name: true, workerType: true, discipline: true } } }, orderBy: { askedAt: "asc" } });
  const deciders = await prisma.user.findMany({ where: { id: { in: rows.map(r => r.decidedById).filter((x): x is number => !!x) } }, select: { id: true, name: true, email: true } });
  const has = new Set(rows.map(r => r.crew.id));
  // Freelancers with logins booked on this show's crew bookings and not asked yet (booked by the office without
  // them accepting in the app, say)
  const picks = await prisma.crewPlanPick.findMany({
    where: { status: { in: BOOKED }, plan: { productionId, isTemplate: false, status: { not: "cancelled" } }, crew: { workerType: "freelancer", userId: { not: null } } },
    select: { crew: { select: { id: true, name: true, discipline: true } } },
  });
  const booked = [...new Map(picks.filter(k => k.crew && !has.has(k.crew.id)).map(k => [k.crew!.id, k.crew!])).values()];
  const people = await prisma.crew.findMany({ where: { userId: { not: null }, id: { notIn: [...has] } }, select: { id: true, name: true, workerType: true, discipline: true }, orderBy: { name: "asc" }, take: 2000 });
  const venueIds = [...new Set([p.venueId, ...p.tourStops.map(s => s.venueId)].filter((x): x is number => !!x))];
  const chosen = new Set(p.crewVenueDocs.map(x => x.venueDocumentId));
  const docs = await prisma.venueDocument.findMany({ where: { venueId: { in: venueIds } }, select: { id: true, name: true, kind: true, venue: { select: { name: true } } }, orderBy: [{ venueId: "asc" }, { name: "asc" }] });
  return {
    endsOn, getOut: getOutOf(p),
    rows: rows.map(r => ({ ...r, decidedBy: deciders.find(u => u.id === r.decidedById)?.name ?? deciders.find(u => u.id === r.decidedById)?.email ?? null, crew: r.crew })),
    booked,
    people,
    venueDocs: docs.map(d => ({ id: d.id, name: d.name, kind: d.kind, venue: d.venue.name, chosen: chosen.has(d.id) })),
  };
}

/** Give, refuse or take away someone's access (or add them by hand). */
export async function setShowAccess(productionId: number, crewId: number, status: "given" | "denied" | "removed", byId: number, byHand: boolean) {
  const crew = await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, name: true, userId: true } });
  if (!crew) return { error: "Not someone in the crew list" };
  if (status === "given" && !crew.userId) return { error: `${crew.name} hasn't got a login for the app yet` };
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { name: true } });
  if (!p) return { error: "Not found" };
  const before = await prisma.showCrewAccess.findUnique({ where: { productionId_crewId: { productionId, crewId } }, select: { status: true } });
  const row = await prisma.showCrewAccess.upsert({
    where: { productionId_crewId: { productionId, crewId } },
    create: { productionId, crewId, status, source: byHand ? "by_hand" : "booking", decidedAt: new Date(), decidedById: byId },
    update: { status, decidedAt: new Date(), decidedById: byId },
  });
  if (status === "given" && before?.status !== "given" && crew.userId) {
    await notify([crew.userId], { kind: "crew_booking", title: `You can see ${p.name} in the app`, body: "Venue info, the toolbox talk, documents to read and sign, and tasks.", link: null }).catch(() => null);
  }
  return { row };
}

/** For the PM's H&S tab: each document crew must sign, and who has signed this version. */
export async function pmSignsView(productionId: number) {
  const docs = await prisma.hSDocument.findMany({
    where: { productionId },
    select: { id: true, name: true, crewSign: true, version: true, versionAt: true, createdAt: true, tourStopId: true, signs: { select: { version: true, name: true, signedAt: true, crewId: true }, orderBy: { signedAt: "asc" } } },
    orderBy: { name: "asc" },
  });
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { ...SHOW_DATES } });
  const endsOn = p ? accessEndsOn(getOutOf(p)) : null;
  const t = today();
  const access = await prisma.showCrewAccess.findMany({ where: { productionId, status: "given" }, select: { crew: { select: { id: true, name: true } } } });
  const open = accessOpen("given", endsOn, t) ? access.map(a => a.crew) : [];
  return docs.map(d => {
    const now = d.signs.filter(s => s.version === d.version);
    const done = new Set(now.map(s => s.crewId));
    return {
      id: d.id, name: d.name, crewSign: d.crewSign, version: d.version, versionAt: d.versionAt ?? d.createdAt, tourStopId: d.tourStopId,
      signed: now.map(s => ({ name: s.name, at: s.signedAt })),
      waiting: d.crewSign ? open.filter(c => !done.has(c.id)).map(c => c.name) : [],
    };
  });
}
