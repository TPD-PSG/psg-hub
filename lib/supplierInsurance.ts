// A supplier's insurance from the supplier form (12 Dec 2026). Pure, so the tests can use it.
// Fields left out of the body are left as they are (undefined); blanks clear them (null).

const text = (v: unknown, max = 120): string | null | undefined =>
  v === undefined ? undefined : typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

export function insuranceFields(body: Record<string, unknown>): { error: string } | {
  insuranceProvider?: string | null; insurancePolicyNo?: string | null; insuranceCover?: string | null; insuranceExpiry?: Date | null;
} {
  let expiry: Date | null | undefined;
  const raw = body.insuranceExpiry;
  if (raw === undefined) expiry = undefined;
  else if (raw === null || raw === "") expiry = null;
  else if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw) && !isNaN(Date.parse(raw.slice(0, 10)))) expiry = new Date(`${raw.slice(0, 10)}T00:00:00.000Z`);
  else return { error: "The insurance expiry date isn't a date" };
  return {
    insuranceProvider: text(body.insuranceProvider),
    insurancePolicyNo: text(body.insurancePolicyNo, 60),
    insuranceCover: text(body.insuranceCover, 60),
    insuranceExpiry: expiry,
  };
}

/** "expired", "soon" (within 30 days) or "ok"; null when there's no date. */
export function insuranceState(expiry: Date | string | null | undefined, now = new Date()): "expired" | "soon" | "ok" | null {
  if (!expiry) return null;
  const d = new Date(expiry).getTime();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (d < today) return "expired";
  return d - today <= 30 * 86_400_000 ? "soon" : "ok";
}
