// Past (and coming) shows at a venue (14 Dec 2026). Pure, shared with the tests.
export type VisitIn = { productionId: number; name: string; company: string | null; from: Date | null; to: Date | null; kind: "show" | "tour" };
export type Visit = { productionId: number; name: string; company: string | null; from: string | null; to: string | null; kind: "show" | "tour"; when: "past" | "now" | "coming" | "undated" };

/** Newest first; a show listed both as its home venue and as a tour stop keeps the tour stop's dates. */
export function venueVisits(rows: VisitIn[], now: Date): Visit[] {
  const seen = new Map<string, VisitIn>();
  for (const r of rows) {
    const key = `${r.productionId}-${r.kind === "tour" ? r.from?.getTime() ?? "" : "home"}`;
    if (r.kind === "show" && [...seen.values()].some(v => v.kind === "tour" && v.productionId === r.productionId)) continue;
    if (r.kind === "tour") for (const [k, v] of seen) if (v.kind === "show" && v.productionId === r.productionId) seen.delete(k);
    if (!seen.has(key)) seen.set(key, r);
  }
  const day = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const today = day(now);
  return [...seen.values()].map(r => ({
    productionId: r.productionId, name: r.name, company: r.company, kind: r.kind,
    from: r.from?.toISOString() ?? null, to: (r.to ?? r.from)?.toISOString() ?? null,
    when: !r.from ? "undated" as const : day(r.to ?? r.from) < today ? "past" as const : day(r.from) > today ? "coming" as const : "now" as const,
  })).sort((a, b) => (b.from ?? "").localeCompare(a.from ?? ""));
}
