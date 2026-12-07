// Productions list sort (Toby, 8 Dec 2026): by name, or start date either way; undated shows go last.
export type SortKey = "name" | "date-asc" | "date-desc";
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Name (A–Z)" },
  { key: "date-asc", label: "Start date (soonest first)" },
  { key: "date-desc", label: "Start date (latest first)" },
];
export function sortProductions<T extends { name: string; startDate: string | null }>(list: T[], by: SortKey): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base", numeric: true });
  if (by === "name") return [...list].sort(byName);
  const t = (p: T) => (p.startDate ? new Date(p.startDate).getTime() : NaN);
  return [...list].sort((a, b) => {
    const x = t(a), y = t(b);
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? byName(a, b) : Number.isNaN(x) ? 1 : -1;
    return (by === "date-asc" ? x - y : y - x) || byName(a, b);
  });
}

