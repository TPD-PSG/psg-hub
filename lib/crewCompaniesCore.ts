// Which PSG companies have used each crew member (14 Dec 2026). Pure, shared with the tests.
export type Use = { crewId: number; entityId: number | null; at: Date | null };
export type CompanyUse = { entityId: number; name: string; color: string | null; times: number; last: string | null };

/** Per person: each company that booked them, how many bookings, and the latest, most used first. */
export function companiesByCrew(uses: Use[], entities: Map<number, { name: string; color: string | null }>): Map<number, CompanyUse[]> {
  const by = new Map<number, Map<number, { times: number; last: number }>>();
  for (const u of uses) {
    if (u.entityId == null || !entities.has(u.entityId)) continue;
    const m = by.get(u.crewId) ?? by.set(u.crewId, new Map()).get(u.crewId)!;
    const e = m.get(u.entityId) ?? { times: 0, last: 0 };
    e.times += 1;
    if (u.at && u.at.getTime() > e.last) e.last = u.at.getTime();
    m.set(u.entityId, e);
  }
  const out = new Map<number, CompanyUse[]>();
  for (const [crewId, m] of by) {
    out.set(crewId, [...m].map(([entityId, e]) => ({ entityId, name: entities.get(entityId)!.name, color: entities.get(entityId)!.color, times: e.times, last: e.last ? new Date(e.last).toISOString() : null }))
      .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name)));
  }
  return out;
}
