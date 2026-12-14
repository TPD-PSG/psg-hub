// What the Venues page reads for one venue in full (round 4 audit: the list no longer carries it).
/** One venue in full: its tech spec, notes and contacts (techSpecFile, the base64 file, only on download). */
export const VENUE_FULL = {
  id: true, name: true, type: true, city: true, address: true, postcode: true,
  phone: true, email: true, website: true, techSpecUrl: true, capacity: true,
  techNotes: true, techSpecs: true, techSpecName: true, techSpecMime: true,
  notes: true, logoMime: true, // logoMime set = it has a logo (14 Dec 2026)
  supplierId: true, supplier: { select: { id: true, name: true } }, // supplier places (6 Dec 2026)
  contacts: { orderBy: { name: "asc" as const } },
  dropOff: true, // read-only here; Night Run owns it
  _count: { select: { contacts: true } },
};
