// Venue pack per tour stop (14 Dec 2026, roadmap quick win): one PDF for a stop with the dates, the venue's
// details and tech spec (the venue directory's own sections), its contacts, our rider notes and crew calls for
// it, and the hotels booked for those dates. This file shapes the data; no database, so tests can import it.
import { SECTIONS, showValue } from "./venueDirectoryCore.ts";
import { callsByPhase, type CrewCall, type RiderSection } from "./riderCore.ts";

export type PackRow = [string, string];
export type PackBlock =
  | { kind: "rows"; title: string; rows: PackRow[] }
  | { kind: "table"; title: string; head: string[]; body: string[][] }
  | { kind: "text"; title: string; text: string };
export type VenuePack = { show: string; logoUrl: string | null; venueLogoUrl?: string | null; stop: number; venue: string; subtitle: string; techSpecUrl: string | null; blocks: PackBlock[] };

type Row = Record<string, unknown>;
export type PackInput = {
  production: { name: string; logoUrl: string | null };
  stop: { stopNumber: number; loadInDate: Date | string | null; startDate: Date | string | null; endDate: Date | string | null; performanceStart: Date | string | null; performanceEnd: Date | string | null; notes: string | null };
  venue: Row & { id?: number; logoMime?: string | null; name: string; city: string | null; techSpecUrl: string | null; address?: string | null; postcode?: string | null; phone?: string | null; email?: string | null; website?: string | null; capacity?: number | null };
  dropOff: Row | null; detail: Row | null;
  contacts: { name: string; role: string | null; phone: string | null; email: string | null; notes: string | null }[];
  rider: { sections: RiderSection[]; crewCalls: CrewCall[] } | null;
  venueNotes: Record<string, string>;
  getInNotes?: { text: string; createdAt: Date | string }[]; // the venue's get-in notes (14 Dec 2026)
  hotels: { hotel: { name: string; address: string | null; postcode: string | null; phone: string | null }; guestName: string | null; roomType: string | null; checkIn: Date | string; checkOut: Date | string; confirmationNo: string | null }[];
};

const day = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", year: "numeric" }) : null);

export function buildVenuePack(p: PackInput): VenuePack {
  const blocks: PackBlock[] = [];
  const s = p.stop;
  const perf = s.performanceStart ? `${day(s.performanceStart)}${s.performanceEnd && day(s.performanceEnd) !== day(s.performanceStart) ? ` to ${day(s.performanceEnd)}` : ""}` : null;
  const dates: PackRow[] = ([["Load in", day(s.loadInDate)], ["First day", day(s.startDate)], ["Performances", perf], ["Get out", day(s.endDate)]] as [string, string | null][])
    .filter((r): r is PackRow => !!r[1]);
  if (dates.length) blocks.push({ kind: "rows", title: "Dates", rows: dates });
  const v = p.venue;
  const place: PackRow[] = ([["Address", [v.address, v.postcode].filter(Boolean).join(", ")], ["Phone", v.phone], ["Email", v.email], ["Website", v.website], ["Capacity", typeof v.capacity === "number" ? v.capacity.toLocaleString("en-GB") : null], ["Tech spec", v.techSpecUrl]] as [string, unknown][])
    .map(([k, x]) => [k, typeof x === "string" ? x.trim() : x] as [string, unknown]).filter((r): r is PackRow => typeof r[1] === "string" && !!r[1]);
  if (place.length) blocks.push({ kind: "rows", title: "Venue", rows: place });
  if (s.notes?.trim()) blocks.push({ kind: "text", title: "Notes for this stop", text: s.notes.trim() });
  if (p.getInNotes?.length) blocks.push({ kind: "rows", title: "Get-in notes from past visits", rows: p.getInNotes.map(n => [new Date(n.createdAt).toLocaleDateString("en-GB", { timeZone: "Europe/London", month: "short", year: "numeric" }), n.text] as PackRow) });

  // The venue directory's sections, in its order, with only the values that are filled in
  const tables: Record<string, Row | null> = { venue: p.venue, dropOff: p.dropOff, detail: p.detail };
  for (const sec of SECTIONS) {
    const row = tables[sec.table];
    if (!row || sec.key === "details") continue; // the directory's own housekeeping, not for the crew
    const rows = sec.fields.map(f => [f.label, showValue(f, row[f.key])] as [string, string | null]).filter((r): r is PackRow => !!r[1] && r[0] !== "Name");
    if (rows.length) blocks.push({ kind: "rows", title: sec.title, rows });
  }

  if (p.contacts.length) blocks.push({ kind: "table", title: "Venue contacts", head: ["Name", "Role", "Phone", "Email"], body: p.contacts.map(c => [c.name, c.role ?? "", c.phone ?? "", c.email ?? ""]) });

  // Our rider: this venue's notes under each section, and the crew calls (the venue's own if set)
  if (p.rider) {
    const notes = p.rider.sections.filter(x => !x.hidden && p.venueNotes[x.id]?.trim()).map(x => [x.title, p.venueNotes[x.id].trim()] as PackRow);
    if (notes.length) blocks.push({ kind: "rows", title: "Rider notes for this venue", rows: notes });
    const calls = callsByPhase(p.rider.crewCalls).flatMap(g => g.calls.map(c => [g.label, c.when, c.lines.filter(l => l.count).map(l => `${l.count} ${l.dept}`).join(", "), c.note]));
    if (calls.length) blocks.push({ kind: "table", title: "Crew calls", head: ["Call", "When", "Crew", "Note"], body: calls });
  }

  if (p.hotels.length) {
    blocks.push({ kind: "table", title: "Hotels", head: ["Hotel", "Guest", "Room", "In", "Out", "Confirmation"],
      body: p.hotels.map(h => [[h.hotel.name, [h.hotel.address, h.hotel.postcode].filter(Boolean).join(", "), h.hotel.phone].filter(Boolean).join("\n"), h.guestName ?? "", h.roomType ?? "", day(h.checkIn) ?? "", day(h.checkOut) ?? "", h.confirmationNo ?? ""]) });
  }

  return {
    show: p.production.name, logoUrl: p.production.logoUrl, venueLogoUrl: p.venue.logoMime && p.venue.id ? `/api/venues/${p.venue.id}/logo` : null, stop: s.stopNumber, venue: p.venue.name,
    subtitle: [p.venue.city, dates[0] ? `${dates[0][0]} ${dates[0][1]}` : null].filter(Boolean).join(" · "),
    techSpecUrl: p.venue.techSpecUrl, blocks,
  };
}

/** Hotel bookings that overlap the stop: checked in before it ends and out after it starts. */
export function overlaps(b: { checkIn: Date | string; checkOut: Date | string }, from: Date | string | null, to: Date | string | null) {
  if (!from && !to) return false;
  const a = new Date(from ?? to!), z = new Date(to ?? from!);
  z.setUTCHours(23, 59, 59, 999);
  const ci = new Date(b.checkIn), co = new Date(b.checkOut);
  const start = new Date(a); start.setUTCDate(start.getUTCDate() - 1); // the night before the load in counts
  return ci <= z && co >= start;
}

export const packFilename = (show: string, stop: number, venue: string) =>
  `${`${show} stop ${stop} ${venue} venue pack`.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim()}.pdf`;
