// Comparing a scheduled job's secret in constant time (round 5 audit, 13 Dec 2026), so how long a wrong
// guess takes says nothing about how close it was. Both sides are hashed first, so lengths don't leak either.
import { createHash, timingSafeEqual } from "node:crypto";

export function sameSecret(given: string | null | undefined, want: string | null | undefined): boolean {
  if (!given || !want) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(given), h(want));
}
