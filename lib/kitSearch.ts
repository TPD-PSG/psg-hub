// The hire kit picker's search rules (5 Dec 2026), kept here so they can be tested.

/** "12 x source 4", "12x source", "12 source" → quantity 12 and the rest as the search. */
export function splitQty(q: string): { qty: number | null; text: string } {
  const m = q.match(/^\s*(\d{1,4})\s*(?:x|×|\*)?\s+(.+)$/i) ?? q.match(/^\s*(\d{1,4})\s*(?:x|×|\*)(.+)$/i);
  return m ? { qty: Math.max(1, Number(m[1])), text: m[2].trim() } : { qty: null, text: q.trim() };
}

type Searchable = { name: string; category?: string | null; folder?: string | null; manufacturer?: string | null; model?: string | null };
/** Products matching every word typed (in any of name, category, folder, make, model), names starting with the first word first. */
export function searchKit<T extends Searchable>(items: T[], text: string, limit = 8): T[] {
  const w = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!w.length) return [];
  const hay = (p: T) => [p.name, p.category, p.folder, p.manufacturer, p.model].filter(Boolean).join(" ").toLowerCase();
  return items.filter(p => w.every(x => hay(p).includes(x)))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(w[0])) - Number(!b.name.toLowerCase().startsWith(w[0])) || a.name.localeCompare(b.name))
    .slice(0, limit);
}
