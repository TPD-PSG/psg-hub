// Events stage 3.6 (19 Dec 2026): dates and sites for roadshows and series. Each date has its own licences (on Safety
// and licensing, marked with the site), crew (counted from crew bookings on that day) and run sheet (its day, named
// by the site). The events lead, PMs and directors keep the list; whoever sees the section looks.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { eventsRules } from "@/lib/eventSettings";
import { readPlan } from "@/lib/crewPlanCore";
import { datesOf, readIds } from "@/lib/crewPickCore";
import { eventDays, roleSees, LICENCE_STATUS, licenceWhen, type EventsRole, type LicenceStatus } from "@/lib/eventsCore";
import { crewLabel, siteCheck, siteDays, sitesLine } from "@/lib/eventSitesCore";

export const canEditSites = (r: EventsRole | null) => r === "lead" || r === "pm" || r === "director";
export const MAX_SITES = 60;

/** Who sees "Dates and sites" looks; the events lead, PMs and directors change it. */
export async function loadSites(id: string, edit: boolean) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!roleSees(got.v.eventsRole, "dates", await eventsRules())) return { error: NextResponse.json({ error: "Dates and sites aren't part of your events role" }, { status: 403 }) };
  if (edit && !canEditSites(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, PMs and directors can change dates and sites" }, { status: 403 }) };
  return got;
}

/** Crew booked per day: distinct crew on live bookings for the event's production. */
async function crewByDay(productionId: number) {
  const picks = await prisma.crewPlanPick.findMany({
    where: { status: { notIn: ["quote", "released", "declined"] }, crewId: { not: null }, plan: { productionId, isTemplate: false, status: { not: "cancelled" } } },
    select: { crewId: true, dayIds: true, plan: { select: { content: true } } },
  });
  const by = new Map<string, Set<number>>();
  for (const p of picks) for (const d of datesOf(readPlan(p.plan.content), readIds(p.dayIds))) { if (!by.has(d)) by.set(d, new Set()); by.get(d)!.add(p.crewId!); }
  return by;
}

export async function sitesJson(eventId: number, productionId: number, role: EventsRole | null) {
  const [sites, licences, crew] = await Promise.all([
    prisma.eventSite.findMany({ where: { eventRecordId: eventId }, orderBy: [{ day: "asc" }, { id: "asc" }] }),
    prisma.eventLicence.findMany({ where: { eventRecordId: eventId, siteId: { not: null } }, orderBy: [{ date: "asc" }, { id: "asc" }] }),
    crewByDay(productionId),
  ]);
  return {
    canEdit: canEditSites(role),
    line: sitesLine(sites),
    sites: sites.map(s => {
      const mine = licences.filter(l => l.siteId === s.id);
      const booked = crew.get(s.day)?.size ?? 0;
      return {
        id: s.id, day: s.day, site: s.site, postcode: s.postcode, status: s.status, crewNeeded: s.crewNeeded, notes: s.notes,
        crewBooked: booked, crew: crewLabel(booked, s.crewNeeded), crewShort: s.status !== "cancelled" && s.crewNeeded != null && booked < s.crewNeeded,
        check: siteCheck(s.status, mine),
        licences: mine.map(l => ({ id: l.id, what: l.what, when: licenceWhen(l.dateKind, l.date), status: l.status, show: LICENCE_STATUS[l.status as LicenceStatus] ?? { label: l.status, tone: null } })),
      };
    }),
  };
}

/** The event's days for run sheets and phones: a roadshow's dates (named by site) when it has any, else build to de-rig. */
export async function eventDayList(e: { id: number; liveStart: Date | null; liveEnd: Date | null; production: { startDate: Date | null; endDate: Date | null } }): Promise<{ day: string; phase: string }[]> {
  const sites = await prisma.eventSite.findMany({ where: { eventRecordId: e.id }, select: { day: true, site: true, status: true } });
  const days = siteDays(sites);
  return days.length ? days : eventDays(e.production.startDate, e.liveStart, e.liveEnd, e.production.endDate);
}

/** A licence's site must be one of this event's dates. */
export async function siteOnEvent(siteId: unknown, eventId: number): Promise<number | null | false> {
  if (siteId === null || siteId === "" || siteId === undefined) return null;
  const s = await prisma.eventSite.findFirst({ where: { id: Number(siteId) || 0, eventRecordId: eventId }, select: { id: true } });
  return s ? s.id : false;
}
