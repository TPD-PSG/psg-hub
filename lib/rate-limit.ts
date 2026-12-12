// Simple in-memory rate limiter for the login endpoint.
// Tracks failed attempts per IP; resets after the window expires.
const attempts = new Map<string, { count: number; resetAt: number }>();

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export function checkRateLimit(ip: string): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const entry = attempts.get(ip);

  if (!entry || now > entry.resetAt) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfterMs: 0 };
  }

  entry.count += 1;

  if (entry.count > MAX_ATTEMPTS) {
    return { allowed: false, retryAfterMs: entry.resetAt - now };
  }

  return { allowed: true, retryAfterMs: 0 };
}

export function resetRateLimit(ip: string) {
  attempts.delete(ip);
}

/** A per-key allowance: `max` uses per `windowMs` (e.g. AI calls per person). In memory, per server. */
const buckets = new Map<string, number[]>();
let calls = 0;
export function allowUse(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  // Now and then, forget keys with nothing in the last day, so the map can't grow for ever (round 4 audit)
  if (++calls % 1000 === 0) for (const [k, t] of buckets) if (!t.length || now - t[t.length - 1] > 86_400_000) buckets.delete(k);
  const hits = (buckets.get(key) ?? []).filter(t => now - t < windowMs);
  if (hits.length >= max) { buckets.set(key, hits); return false; }
  hits.push(now);
  buckets.set(key, hits);
  return true;
}

/** Wrong tries only (13 Dec 2026): a cap that a right answer never uses up. */
const fails = new Map<string, number[]>();
export function tooManyFails(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (fails.get(key) ?? []).filter(t => now - t < windowMs);
  fails.set(key, list);
  return list.length >= max;
}
export function noteFail(key: string) {
  const list = fails.get(key) ?? [];
  list.push(Date.now());
  if (list.length > 500) list.splice(0, list.length - 500);
  fails.set(key, list);
}
