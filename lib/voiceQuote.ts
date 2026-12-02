// Voice quote (roadmap idea from TWS, 2 Dec 2026): a spoken walkthrough of the drawings (materials,
// labour and build method, piece by piece) becomes a rough first quote to build from. The browser
// turns speech into text; Claude turns the text into items and lines, matching the workshop's own
// stock and labour types; this file then costs each line from real numbers where it can.
// (no imports: the quote editor uses this file in the browser too)
const nullable = (type: "string" | "integer" | "number", description?: string) => ({ type: [type, "null"], ...(description ? { description } : {}) });
const objectSchema = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

export const TRANSCRIPT_MIN = 20;
export const TRANSCRIPT_MAX = 20000;

export type StockRef = { id: number; name: string; unit: string; unitCost: number | null };
export type LabourRef = { id: number; name: string; dayRate: number | null };

export type DraftLine = {
  kind: "material" | "labour" | "misc"; description: string; quantity: number; unit: string | null;
  stockItemId: number | null; labourTypeId: number | null; estimatedUnitCost: number | null;
};
export type Draft = { items: { name: string; lines: DraftLine[] }[]; assumptions: string[] };

export const DRAFT_SCHEMA = objectSchema({
  items: {
    type: "array", description: "One item per piece of scenery (or group of work) mentioned, in the order spoken",
    items: objectSchema({
      name: { type: "string", description: "The piece, e.g. 'Truck 1 – panelled flats'" },
      lines: {
        type: "array",
        items: objectSchema({
          kind: { type: "string", enum: ["material", "labour", "misc"] },
          description: { type: "string" },
          quantity: { type: "number" },
          unit: nullable("string", "e.g. sheet, length, each, m, day, hour"),
          stockItemId: nullable("integer", "id of the matching stock item, only when it's clearly the same material"),
          labourTypeId: nullable("integer", "id of the matching labour type, for labour lines"),
          estimatedUnitCost: nullable("number", "your best guess at the UK trade cost per unit in GBP ex VAT, only when there's no stock match; null for labour"),
        }),
      },
    }),
  },
  assumptions: { type: "array", items: { type: "string" }, description: "Anything unclear or guessed that the estimator should check, short" },
});

export function draftPrompt(transcript: string, stock: StockRef[], labour: LabourRef[]) {
  const stockList = stock.map(s => `${s.id} | ${s.name} | ${s.unit}`).join("\n") || "(none)";
  const labourList = labour.map(l => `${l.id} | ${l.name}`).join("\n") || "(none)";
  return {
    system: "You turn a theatre scenery workshop estimator's spoken walkthrough of a set of drawings into a first rough quote: items (pieces), each with material, labour and misc lines. "
      + "Use only what is said; don't add pieces or work that isn't mentioned. Speech-to-text mistakes are likely, so read for meaning. "
      + "Materials: give quantities in the units of the matching stock item when there is one, and set stockItemId only when it is clearly the same material; otherwise leave it null and estimate a unit cost. "
      + "Labour: one line per trade per piece, in days (or hours if they say hours), matched to a labour type when one fits. "
      + "Keep descriptions short and in the estimator's words. List anything unclear or guessed under assumptions.",
    content: [{ type: "text" as const, text: `Stock items (id | name | unit):\n${stockList}\n\nLabour types (id | name):\n${labourList}\n\nWalkthrough transcript:\n${transcript}` }],
  };
}

export type QuoteLineOut = { section: string; description: string; quantity: number; unit: string; unitCost: number; unitPrice: number; kind: string; estimated: boolean };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Cost Claude's draft from the workshop's own numbers: stock cost, labour type day rate (hours ÷ 8),
 *  else the standard workshop day rate, else Claude's estimate (flagged). Price = cost + markup. */
export function costDraft(draft: Draft, refs: { stock: StockRef[]; labour: LabourRef[]; dayRate: number | null; markupPct: number }) {
  const stock = new Map(refs.stock.map(s => [s.id, s])), labour = new Map(refs.labour.map(l => [l.id, l]));
  const up = (c: number) => r2(c * (1 + refs.markupPct / 100));
  const lines: QuoteLineOut[] = [];
  let estimated = 0, unpriced = 0;
  for (const item of draft.items ?? []) {
    const section = (item.name ?? "").trim().slice(0, 120) || "Item";
    for (const l of item.lines ?? []) {
      const description = (l.description ?? "").trim().slice(0, 300);
      const quantity = Number.isFinite(l.quantity) && l.quantity > 0 ? r2(l.quantity) : 1;
      if (!description) continue;
      const kind = l.kind === "labour" || l.kind === "misc" ? l.kind : "material";
      let unit = (l.unit ?? "").trim().slice(0, 20);
      let cost: number | null = null, guessed = false;
      if (kind === "labour") {
        const lt = l.labourTypeId != null ? labour.get(l.labourTypeId) : undefined;
        const day = lt?.dayRate ?? refs.dayRate;
        const hours = /^h(ou)?rs?$/i.test(unit);
        if (!hours) unit = "day";
        if (day != null) cost = hours ? day / 8 : day;
      } else {
        const s = l.stockItemId != null ? stock.get(l.stockItemId) : undefined;
        if (s) { unit = s.unit || unit; cost = s.unitCost ?? null; }
        if (cost == null && l.estimatedUnitCost != null && Number.isFinite(l.estimatedUnitCost) && l.estimatedUnitCost >= 0) { cost = l.estimatedUnitCost; guessed = true; }
      }
      if (guessed) estimated++;
      if (cost == null) unpriced++;
      const c = r2(cost ?? 0);
      lines.push({ section, description: kind === "labour" && l.labourTypeId != null && labour.get(l.labourTypeId) && !description.toLowerCase().includes(labour.get(l.labourTypeId)!.name.toLowerCase()) ? `${labour.get(l.labourTypeId)!.name}: ${description}` : description, quantity, unit, unitCost: c, unitPrice: up(c), kind, estimated: guessed });
    }
  }
  const notes: string[] = [];
  if (estimated) notes.push(`${estimated} material line${estimated === 1 ? " is" : "s are"} priced from Claude's estimate (marked "estimate"): check them against a supplier.`);
  if (unpriced) notes.push(`${unpriced} line${unpriced === 1 ? " has" : "s have"} no cost yet: fill ${unpriced === 1 ? "it" : "them"} in.`);
  return { lines, notes, assumptions: (draft.assumptions ?? []).map(a => String(a).trim()).filter(Boolean).slice(0, 20) };
}
