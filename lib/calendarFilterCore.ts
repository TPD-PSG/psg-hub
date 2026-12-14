// Calendar filters by company and by person (14 Dec 2026). Pure, so the tests and the browser share it.

export type FilterEvent = { productionId: number | null; personId?: number | null };
export type FilterProduction = { id: number; entityId: number | null; teamIds: number[] };
export type FilterAssignment = { userId: number; production: { id: number } };
export type CalendarFilter = { companyId: number | null; personId: number | null };

/** Production ids a person works on: on its team, or given a show assignment on it. */
export function personShows(personId: number, productions: FilterProduction[], assignments: FilterAssignment[]): Set<number> {
  const ids = new Set<number>();
  for (const p of productions) if (p.teamIds.includes(personId)) ids.add(p.id);
  for (const a of assignments) if (a.userId === personId) ids.add(a.production.id);
  return ids;
}

/** Keep the entries that match. A company keeps only its shows' entries; a person keeps their own leave
 *  and tasks plus the shows they work on. Meetings and other entries with no show or person drop out. */
export function filterEvents<E extends FilterEvent>(events: E[], f: CalendarFilter, productions: FilterProduction[], assignments: FilterAssignment[]): E[] {
  if (f.companyId == null && f.personId == null) return events;
  const entityOf = new Map(productions.map(p => [p.id, p.entityId]));
  const shows = f.personId != null ? personShows(f.personId, productions, assignments) : null;
  return events.filter(ev => {
    if (f.companyId != null && (ev.productionId == null || entityOf.get(ev.productionId) !== f.companyId)) return false;
    if (f.personId != null) {
      if (ev.personId != null) return ev.personId === f.personId;
      if (ev.productionId == null || !shows!.has(ev.productionId)) return false;
    }
    return true;
  });
}

export function filterAssignments<A extends FilterAssignment>(assignments: A[], f: CalendarFilter, productions: FilterProduction[]): A[] {
  const entityOf = new Map(productions.map(p => [p.id, p.entityId]));
  return assignments.filter(a =>
    (f.companyId == null || entityOf.get(a.production.id) === f.companyId) && (f.personId == null || a.userId === f.personId));
}

/** People to pick from: everyone on a team, with a show assignment, or with an entry, A to Z. */
export function filterPeople(productions: { team?: { user: { id: number; name: string } }[] }[], assignments: { user: { id: number; name: string } }[], events: { personId?: number | null; personName?: string | null }[]) {
  const m = new Map<number, string>();
  for (const p of productions) for (const t of p.team ?? []) m.set(t.user.id, t.user.name);
  for (const a of assignments) m.set(a.user.id, a.user.name);
  for (const e of events) if (e.personId != null && e.personName) m.set(e.personId, e.personName);
  return [...m.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
