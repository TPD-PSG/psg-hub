// Assets stage 8 (15 Dec 2026): company kit out on a show or site and back at the get-out, and moving
// items between Assets and Kit and stock. The plain rules, so the tests run them.
export class OutInputError extends Error {}

const day = (v: unknown) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new OutInputError("Dates are day, month and year");
  return new Date(`${v}T12:00:00Z`);
};

/** Where it's going: one of our shows, or another site by name; and when it's due back. */
export function parseOutTarget(b: Record<string, unknown>) {
  const productionId = b.productionId == null || b.productionId === "" ? null : Number(b.productionId);
  if (productionId !== null && !Number.isInteger(productionId)) throw new OutInputError("Pick the show");
  const site = typeof b.site === "string" ? b.site.trim().slice(0, 160) || null : null;
  if (!productionId && !site) throw new OutInputError("Pick the show, or type where it's going");
  return { productionId, site: productionId ? null : site, dueBack: day(b.dueBack) };
}

/** Asset numbers from a scan or a pasted list: one per line, comma or space. */
export function parseNumbers(v: unknown): string[] {
  const raw = Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/[\s,;]+/) : [];
  return [...new Set(raw.map(x => x.trim().replace(/^#/, "").toUpperCase()).filter(Boolean))].slice(0, 200);
}

/** Overdue once the day it was due back has gone (London days, as YYYY-MM-DD). */
export const outOverdue = (dueBack: Date | string | null | undefined, today: string) => !!dueBack && new Date(dueBack).toISOString().slice(0, 10) < today;

export const MOVE_DIRECTIONS = { to_kit: "Assets → Kit and stock", to_asset: "Kit and stock → Assets" } as const;
export type MoveDirection = keyof typeof MOVE_DIRECTIONS;

export function parseMove(b: Record<string, unknown>) {
  const reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 1000) : "";
  if (!reason) throw new OutInputError("Give the reason for moving it");
  return reason;
}
