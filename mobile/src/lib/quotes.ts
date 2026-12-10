// Kit quotes on the phone (stage 7d): the rentals space's hires as the Hub's own routes send them.
export type QuoteRow = {
  id: number; number: string; title: string; clientName: string | null; status: string; kind?: string | null;
  outDate: string; returnDate: string; items: number; sections: number; net: number; production: { id: number; name: string } | null;
};
export type QuoteProduct = {
  id: number; name: string; category: string | null; dayRate: number | null; weekRate: number | null; archived?: boolean;
  accessories: { productId: number; quantity: number }[]; units: { available: number };
};
export type RentalsSpace = {
  products: QuoteProduct[]; hires: QuoteRow[];
  clients: { id: number; name: string; billingEmail: string | null }[]; productions: { id: number; name: string }[];
};

export type QuoteLine = {
  id?: number; productId: number; quantity: number; note: string | null; dayRate: number | null; weekRate: number | null; unitPrice: number | null;
  discountPct: number | null; rateBasis: string | null; accessoryOf: number | null; sectionId?: number | null;
  product: { id: number; name: string; category: string | null; dayRate: number | null; weekRate: number | null };
};
export type Quote = {
  id: number; entityId: number; number: string; title: string; status: string; kind: string | null;
  clientId: number | null; clientName: string | null; clientEmail: string | null; productionId: number | null; production: { id: number; name: string } | null;
  outDate: string; returnDate: string; discountPct: number | null; vatRate: number; notes: string | null; validUntil: string | null; rateBasis: string | null;
  lines: QuoteLine[]; charges: { id: number; description: string; quantity: number; unitPrice: number; crewRole: string | null }[];
  sections: { id: number; name: string }[];
  totals: { days: number; weeks: number; kit: number; lineDiscounts: number; hireDiscount: number; charges: number; net: number; vat: number; gross: number; priced: { amount: number; off: number }[] };
  shortages: { productId: number; name: string; wanted: number; free: number; short: number }[];
  versions: { number: number; sentAt: string | null; createdAt: string }[];
  quoteChanged: boolean | null;
  entity: { slug: string | null; name: string };
};
export type SendCheck = {
  to: string | null; subject: string; net: number; gross: number; validUntil: string | null; lines: number; charges: number;
  shortages: Quote["shortages"]; lastSent: { number: number; sentAt: string } | null; changedSinceSent: boolean | null; mailOn: boolean;
  pdf: { name: string; kb: number };
};

export const QUOTE_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "plain" }> = {
  quote: { label: "Quote", tone: "warn" }, confirmed: { label: "Confirmed", tone: "ok" }, out: { label: "Out", tone: "ok" },
  returned: { label: "Returned", tone: "plain" }, cancelled: { label: "Cancelled", tone: "plain" },
};
export const gbp = (n: number | null | undefined) => (n == null ? "—" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** What the phone sends back for each line: everything it had, so prices set on the website stay */
export const lineOut = (l: QuoteLine) => ({
  productId: l.productId, quantity: l.quantity, note: l.note, dayRate: l.dayRate, weekRate: l.weekRate, unitPrice: l.unitPrice,
  discountPct: l.discountPct, rateBasis: l.rateBasis, accessoryOf: l.accessoryOf,
});

/** A product's line, and its accessories' (free, under it), as the website adds them */
export function addProduct(lines: QuoteLine[], p: QuoteProduct, all: QuoteProduct[], qty = 1): QuoteLine[] {
  const at = lines.findIndex((l) => l.productId === p.id && l.accessoryOf == null);
  const base = (x: QuoteProduct, quantity: number, accessoryOf: number | null): QuoteLine => ({
    productId: x.id, quantity, note: null, dayRate: x.dayRate, weekRate: x.weekRate, unitPrice: null, discountPct: null, rateBasis: null, accessoryOf,
    product: { id: x.id, name: x.name, category: x.category, dayRate: x.dayRate, weekRate: x.weekRate },
  });
  if (at >= 0) return setQty(lines, at, lines[at].quantity + qty);
  const extra = p.accessories.map((a) => all.find((x) => x.id === a.productId)).filter((x): x is QuoteProduct => !!x)
    .map((x) => base(x, (p.accessories.find((a) => a.productId === x.id)?.quantity ?? 1) * qty, p.id));
  return [...lines, base(p, qty, null), ...extra];
}

/** Change a line's quantity; its accessories follow (each as many per item as before) */
export function setQty(lines: QuoteLine[], at: number, quantity: number): QuoteLine[] {
  const l = lines[at];
  if (quantity < 1) return lines.filter((x, i) => i !== at && !(l.accessoryOf == null && x.accessoryOf === l.productId));
  return lines.map((x, i) => {
    if (i === at) return { ...x, quantity };
    if (l.accessoryOf == null && x.accessoryOf === l.productId) return { ...x, quantity: Math.max(1, Math.round((x.quantity / Math.max(1, l.quantity)) * quantity)) };
    return x;
  });
}
