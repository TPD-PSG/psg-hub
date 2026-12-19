// Events stage 3.5 (19 Dec 2026): the Met Office forecast for an event's place (its venue, or a postcode for an open
// site), kept on the event and checked against the lowest wind limit on the booked suppliers' certificates. Only the
// live server asks the Met Office (Weather DataHub "Site Specific" daily forecast, key METOFFICE_API_KEY), at most
// every 3 hours per event; the dev server and tests read what's saved. Every 3 hours the Hub checks events in the
// next week and tells the events team once a day when a day goes over the limit.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { londonToday } from "@/lib/today";
import { outsideLookups, whereAre } from "@/lib/geo";
import { cleanPostcode } from "@/lib/geoCore";
import { eventDays } from "@/lib/eventsCore";
import { isStale, readDaily, readSaved, weatherRows, type Saved } from "@/lib/eventWeatherCore";

const URL_DAILY = "https://data.hub.api.metoffice.gov.uk/sitespecific/v0/point/daily";
export const weatherConfigured = () => !!process.env.METOFFICE_API_KEY;

const SELECT = {
  id: true, productionId: true, liveStart: true, liveEnd: true, weather: true, weatherPostcode: true, eventsLeadId: true,
  production: { select: { name: true, startDate: true, endDate: true, venueRef: { select: { name: true, city: true, postcode: true, lat: true, lng: true } }, team: { select: { userId: true, user: { select: { role: true } } } } } },
} as const;
type Ev = NonNullable<Awaited<ReturnType<typeof loadEvent>>>;
const loadEvent = (id: number) => prisma.eventRecord.findUnique({ where: { id }, select: SELECT });

/** Where the forecast is for: the weather postcode, else the venue's map pin, else the venue's postcode. */
async function placeOf(e: Ev): Promise<{ lat: number; lng: number; label: string; from: "postcode" | "venue" } | null> {
  const pc = cleanPostcode(e.weatherPostcode);
  if (pc) { const ll = (await whereAre([pc])).get(pc); return ll ? { ...ll, label: pc, from: "postcode" } : null; }
  const v = e.production.venueRef;
  if (!v) return null;
  const label = [v.name, v.city].filter(Boolean).join(", ");
  if (v.lat != null && v.lng != null) return { lat: v.lat, lng: v.lng, label, from: "venue" };
  const vpc = cleanPostcode(v.postcode);
  const ll = vpc ? (await whereAre([vpc])).get(vpc) : undefined;
  return ll ? { ...ll, label, from: "venue" } : null;
}

async function lowestWind(eventId: number) {
  const certs = await prisma.supplierCertificate.findMany({
    where: { windLimitMph: { not: null }, receivedAt: { not: null }, supplier: { eventBookings: { some: { eventRecordId: eventId, status: { not: "cancelled" } } } } },
    select: { windLimitMph: true, supplier: { select: { name: true } } }, orderBy: { windLimitMph: "asc" }, take: 1,
  });
  return certs[0] ? { mph: certs[0].windLimitMph!, supplier: certs[0].supplier.name } : null;
}

/** Ask the Met Office (live server only, with the key) when the saved forecast is over 3 hours old or the place moved. */
async function refresh(e: Ev, force = false): Promise<Saved | null> {
  const saved = readSaved(e.weather);
  const place = await placeOf(e);
  if (!place || !weatherConfigured() || !outsideLookups()) return saved;
  const moved = !saved || Math.abs(saved.lat - place.lat) > 0.01 || Math.abs(saved.lng - place.lng) > 0.01;
  if (!force && !moved && !isStale(saved?.fetchedAt)) return saved;
  try {
    const q = new URLSearchParams({ latitude: place.lat.toFixed(4), longitude: place.lng.toFixed(4), excludeParameterMetadata: "true", includeLocationName: "true" });
    const r = await fetch(`${URL_DAILY}?${q}`, { headers: { accept: "application/json", apikey: process.env.METOFFICE_API_KEY! }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) { console.error("[event weather] Met Office answered", r.status); return saved; }
    const got = readDaily(await r.json());
    if (!got) return saved;
    const next: Saved = { fetchedAt: new Date().toISOString(), lat: place.lat, lng: place.lng, place: got.place, days: got.days, alerted: moved ? [] : saved?.alerted ?? [] };
    await prisma.eventRecord.update({ where: { id: e.id }, data: { weather: JSON.stringify(next) } });
    return next;
  } catch (err) {
    console.error("[event weather]", err instanceof Error ? err.message : err);
    return saved;
  }
}

function shape(e: Ev, saved: Saved | null, place: Awaited<ReturnType<typeof placeOf>>, wind: Awaited<ReturnType<typeof lowestWind>>) {
  const days = eventDays(e.production.startDate, e.liveStart, e.liveEnd, e.production.endDate);
  const rows = weatherRows(saved?.days ?? [], days, wind?.mph ?? null);
  const first = days[0]?.day ?? null;
  const lastForecast = saved?.days.length ? saved.days[saved.days.length - 1].date : null;
  const shownFrom = first ? new Date(Date.parse(`${first}T12:00:00Z`) - 6 * 864e5).toISOString().slice(0, 10) : null;
  return {
    configured: weatherConfigured(), live: outsideLookups(),
    place: place ? { label: place.label, from: place.from } : null, weatherPostcode: e.weatherPostcode,
    fetchedAt: saved?.fetchedAt ?? null, metPlace: saved?.place ?? null, wind, rows,
    // The event hasn't come into the forecast yet: say from when it will
    waiting: !rows.length && first && (!lastForecast || lastForecast < first) && first >= londonToday() ? shownFrom : null,
    over: rows.filter(r => r.check.tone === "bad").length, near: rows.filter(r => r.check.tone === "warn").length,
  };
}

export async function weatherJson(eventId: number, opts: { refresh?: boolean; force?: boolean } = {}) {
  const e = await loadEvent(eventId);
  if (!e) return null;
  const saved = opts.refresh ? await refresh(e, opts.force) : readSaved(e.weather);
  return shape(e, saved, await placeOf(e), await lowestWind(eventId));
}

/** Every 3 hours: events with a day in the next week; refresh, then tell the events team of days over the limit (once each). */
export async function runWeatherCheck() {
  if (!weatherConfigured() || !outsideLookups()) return 0;
  const today = londonToday(), weekOut = new Date(Date.now() + 7 * 864e5);
  const events = await prisma.eventRecord.findMany({
    where: { status: { in: ["confirmed", "live"] }, OR: [{ liveStart: { lte: weekOut } }, { production: { startDate: { lte: weekOut } } }], AND: [{ OR: [{ production: { endDate: { gte: new Date(`${today}T00:00:00Z`) } } }, { liveEnd: { gte: new Date(`${today}T00:00:00Z`) } }] }] },
    select: SELECT,
  });
  let sent = 0;
  for (const e of events) {
    const saved = await refresh(e);
    if (!saved) continue;
    const wind = await lowestWind(e.id);
    const over = shape(e, saved, null, wind).rows.filter(r => r.check.tone === "bad" && r.day >= today && !saved.alerted.includes(r.day));
    if (!over.length) continue;
    const team = [...new Set([...(e.eventsLeadId ? [e.eventsLeadId] : []), ...e.production.team.filter(t => !["crew", "freelancer", "client", "designer"].includes(t.user.role)).map(t => t.userId)])];
    const days = over.map(r => `${new Date(`${r.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })} gusts ${r.gusts}`).join(", ");
    if (team.length) await notify(team, { kind: "event_weather_over", title: `Wind over the limit at ${e.production.name}`, body: `${days}: the lowest wind limit is ${wind?.mph} mph (${wind?.supplier}). Open the weather plan.`, link: `/events/${e.id}?section=checklist` }).catch(() => null);
    await prisma.eventRecord.update({ where: { id: e.id }, data: { weather: JSON.stringify({ ...saved, alerted: [...saved.alerted, ...over.map(r => r.day)] }) } });
    sent++;
  }
  return sent;
}
