// Accessories on a hire (5 Dec 2026). A product's accessories are other products that go out with it
// (a fog machine's fluid and leads). Adding the product adds them as their own lines straight after
// it, so many per unit, free (price 0) and marked with the product they go with. Changing the
// product's quantity resizes them; removing it removes them. Kept free of React so tests can check it.

export type AccLine = { productId: number; quantity: number; accessoryOf?: number | null; unitPrice?: number | null };
export type AccessoriesOf = (productId: number) => { productId: number; quantity: number }[];

const isMain = (l: AccLine) => l.accessoryOf == null;
const per = (accOf: AccessoriesOf, main: number, acc: number) => accOf(main).find(a => a.productId === acc)?.quantity ?? null;

/** Add a product (and its accessories) to one list of lines, e.g. one section's. A product already
 *  there gets the extra quantity, and its accessories grow with it. `extra` goes on every new line. */
export function addWithAccessories<L extends AccLine>(lines: L[], productId: number, quantity: number, accOf: AccessoriesOf, extra: Partial<L> = {}): L[] {
  const i = lines.findIndex(l => l.productId === productId && isMain(l));
  if (i >= 0) return setMainQuantity(lines, i, Math.min(10_000, lines[i].quantity + quantity), accOf);
  const main = { ...extra, productId, quantity } as L;
  const accs = accOf(productId).filter(a => a.productId !== productId)
    .map(a => ({ ...extra, productId: a.productId, quantity: Math.min(10_000, a.quantity * quantity), accessoryOf: productId, unitPrice: 0 }) as L);
  return [...lines, main, ...accs];
}

/** Change a product's quantity; its accessories follow (so many per unit). */
export function setMainQuantity<L extends AccLine>(lines: L[], index: number, quantity: number, accOf: AccessoriesOf): L[] {
  const main = lines[index];
  if (!main) return lines;
  if (!isMain(main)) return lines.map((l, j) => (j === index ? { ...l, quantity } : l));
  return lines.map((l, j) => {
    if (j === index) return { ...l, quantity };
    if (l.accessoryOf === main.productId) {
      const n = per(accOf, main.productId, l.productId);
      return n != null ? { ...l, quantity: Math.min(10_000, n * quantity) } : l;
    }
    return l;
  });
}

/** Remove a line; removing a product removes its accessories too. */
export function removeLine<L extends AccLine>(lines: L[], index: number): L[] {
  const gone = lines[index];
  if (!gone) return lines;
  return lines.filter((l, j) => j !== index && !(isMain(gone) && l.accessoryOf === gone.productId));
}

/** The lines in the order to show them: each product with its accessories straight after it, and any
 *  accessory whose product isn't there at the end. Gives each line's index in the list it came from. */
export function displayOrder<L extends AccLine>(lines: L[]): { line: L; index: number; under: boolean }[] {
  const out: { line: L; index: number; under: boolean }[] = [];
  const used = new Set<number>();
  lines.forEach((l, i) => {
    if (!isMain(l)) return;
    out.push({ line: l, index: i, under: false }); used.add(i);
    lines.forEach((a, j) => { if (!used.has(j) && a.accessoryOf === l.productId) { out.push({ line: a, index: j, under: true }); used.add(j); } });
  });
  lines.forEach((l, i) => { if (!used.has(i)) out.push({ line: l, index: i, under: false }); });
  return out;
}

/** A product's line and its accessories' lines (indexes), for moving them together. */
export function withItsAccessories(lines: AccLine[], index: number): number[] {
  const m = lines[index];
  if (!m) return [];
  if (!isMain(m)) return [index];
  return [index, ...lines.map((l, j) => (l.accessoryOf === m.productId ? j : -1)).filter(j => j >= 0)];
}
