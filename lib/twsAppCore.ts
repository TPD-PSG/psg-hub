// Phone apps stage 8 (9 Dec 2026): rules behind the TWS Hub app, kept free of the database so the tests
// can check them. Scanning a label, operator pre-use checks, and clocking.

export type Scanned = { kind: "part"; slug: string; jobId: number; partId: number } | { kind: "stored"; slug: string; id: number };
/** What parseScan reads: a label's piece, or (labels from 10 Dec 2026) the token in its no-login link, which the scan route looks up. */
export type ScannedRaw = Scanned | { kind: "token"; token: string };

/** What a label's QR code points at: a build piece (scenery label) or a stored piece. Null if it's neither. */
export function parseScan(raw: unknown): ScannedRaw | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  const part = s.match(/\/spaces\/([a-z0-9-]{2,30})\/jobs\/(\d+)\/stage\/packaged#part-(\d+)$/);
  if (part) return { kind: "part", slug: part[1], jobId: Number(part[2]), partId: Number(part[3]) };
  const tok = s.match(/\/piece\/([A-Za-z0-9_-]{20,40})\/?$/); // scenery labels printed from 10 Dec 2026: the piece's no-login page
  if (tok) return { kind: "token", token: tok[1] };
  const stored = s.match(/\/spaces\/([a-z0-9-]{2,30})\/pieces\/(\d+)\/?$/);
  if (stored) return { kind: "stored", slug: stored[1], id: Number(stored[2]) };
  return null;
}

/** Where scenery labels printed before 10 Dec 2026 point (the piece on its build's Packaged stage, staff only); newer ones use piecePublicUrl. */
export const partLabelUrl = (base: string, slug: string, jobId: number, partId: number) => `${base.replace(/\/$/, "")}/spaces/${slug}/jobs/${jobId}/stage/packaged#part-${partId}`;

export const USE_EVERY = { day: "Every day it's used", week: "Every week" } as const;
export type UseEvery = keyof typeof USE_EVERY;
export const readEvery = (v: unknown): UseEvery | null => (v === "day" || v === "week" ? v : null);

/** A machine's check lines: trimmed, no blanks or repeats, at most 12 of 120 characters. */
export function checkLines(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return raw.split("\n"); } })() : [];
  const out: string[] = [];
  for (const x of Array.isArray(list) ? list : []) {
    const t = typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    if (t && !out.includes(t)) out.push(t);
  }
  return out.slice(0, 12);
}

const ukDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);

export type UseState = "none" | "ok" | "due" | "failed";
/** Where a machine's operator check stands: not set up, fine, due (warn, don't block), or failed (out of use). */
export function preUseState(every: string | null, last: { passed: boolean; createdAt: Date } | null, now = new Date()): UseState {
  const e = readEvery(every);
  if (!e) return "none";
  if (last && !last.passed) return "failed";
  if (!last) return "due";
  if (e === "day") return ukDay(last.createdAt) === ukDay(now) ? "ok" : "due";
  return now.getTime() - last.createdAt.getTime() < 7 * 86_400_000 ? "ok" : "due";
}

/** The out-of-use note a failed check leaves, so a later pass knows it may put the machine back in use. */
export const FAILED_NOTE = "Failed its pre-use check";
export const failedNote = (failed: string[], name: string) => `${FAILED_NOTE} (${name}): ${failed.join("; ") || "see notes"}`.slice(0, 500);
export const fromFailedCheck = (note: string | null | undefined) => !!note && note.startsWith(FAILED_NOTE);

/** Clocked time shown on the phone: "3 h 20 min". */
export function hoursLabel(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`;
}
