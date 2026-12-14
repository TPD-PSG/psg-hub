// The advancing checklist for each tour stop, or the show's one venue (14 Dec 2026): the standard steps
// of advancing a venue, plus any the team adds. The rider and contra lines tick themselves from what's
// already in the Hub; the rest are ticked by hand, with who and when. Pure, so the test runs it.

export type Line = { key: string; label: string; auto?: string }; // auto: the Auto flag that ticks it

export const STANDARD: Line[] = [
  { key: "tech_spec", label: "Venue tech spec in" },
  { key: "rider_sent", label: "Rider sent", auto: "riderSent" },
  { key: "rider_back", label: "Venue's rider answers back" },
  { key: "contra_in", label: "Contra estimate in", auto: "contraIn" },
  { key: "plans", label: "Plans drawn and sent" },
  { key: "get_in", label: "Get-in times and dock agreed" },
  { key: "crew_calls", label: "Local crew calls confirmed" },
  { key: "parking", label: "Truck parking booked" },
  { key: "hotels", label: "Hotels booked" },
  { key: "email", label: "Full advance email sent" },
  { key: "contra_settled", label: "Contra settled", auto: "contraSettled" },
];

export type Tick = { at: string; by: string | null };
export type Checklist = { done: Record<string, Tick>; extra: { key: string; label: string }[] };
export type Auto = Record<string, boolean | undefined>; // e.g. { riderSent, contraIn, contraSettled }
export type Item = { key: string; label: string; done: boolean; auto: boolean; custom: boolean; tick: Tick | null };

export function parseChecklist(raw: string | null | undefined): Checklist {
  try {
    const j = JSON.parse(raw ?? "{}") as Partial<Checklist>;
    const done = j.done && typeof j.done === "object" ? j.done : {};
    const extra = Array.isArray(j.extra) ? j.extra.filter(x => x && typeof x.key === "string" && typeof x.label === "string") : [];
    return { done, extra };
  } catch { return { done: {}, extra: [] }; }
}

/** Every line, in order: the standard ones, then the team's own. */
export function checklistItems(c: Checklist, auto: Auto = {}, standard: Line[] = STANDARD): Item[] {
  const autoOn = (a?: string) => (a ? !!auto[a] : false);
  return [
    ...standard.map(s => {
      const on = autoOn(s.auto);
      return { key: s.key, label: s.label, done: on || !!c.done[s.key], auto: on, custom: false, tick: c.done[s.key] ?? null };
    }),
    ...c.extra.map(x => ({ key: x.key, label: x.label, done: !!c.done[x.key], auto: false, custom: true, tick: c.done[x.key] ?? null })),
  ];
}

export const progress = (items: Item[]) => ({ done: items.filter(i => i.done).length, of: items.length });

export class ChecklistError extends Error {}

/** One change: tick or untick a line, add the team's own line, or remove one of theirs. */
export function applyChange(c: Checklist, body: { tick?: unknown; done?: unknown; add?: unknown; remove?: unknown }, by: string | null, now = new Date(), standard: Line[] = STANDARD): Checklist {
  const next: Checklist = { done: { ...c.done }, extra: [...c.extra] };
  const known = new Set([...standard.map(s => s.key), ...c.extra.map(x => x.key)]);
  if (typeof body.tick === "string") {
    if (!known.has(body.tick)) throw new ChecklistError("That line isn't on the checklist");
    if (body.done === false) delete next.done[body.tick];
    else next.done[body.tick] = { at: now.toISOString(), by };
    return next;
  }
  if (typeof body.add === "string") {
    const label = body.add.trim().slice(0, 120);
    if (!label) throw new ChecklistError("Type what needs doing");
    if (next.extra.length >= 30) throw new ChecklistError("That's the most lines one checklist can have");
    if (checklistItems(c, {}, standard).some(i => i.label.toLowerCase() === label.toLowerCase())) throw new ChecklistError("That's already on the checklist");
    let n = next.extra.length + 1, key = `x${n}`;
    while (known.has(key)) key = `x${++n}`;
    next.extra.push({ key, label });
    return next;
  }
  if (typeof body.remove === "string") {
    if (!next.extra.some(x => x.key === body.remove)) throw new ChecklistError("Only lines the team added can be removed");
    next.extra = next.extra.filter(x => x.key !== body.remove);
    delete next.done[body.remove];
    return next;
  }
  throw new ChecklistError("Nothing to change");
}
