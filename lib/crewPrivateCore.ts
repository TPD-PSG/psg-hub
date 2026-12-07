// Replacing TeamTrack, stage 1b (7 Dec 2026): a person's private details. Directors (admins) and the
// Finance people named in Admin see them all; the PM of a job they're on sees medical and diet only.
// Every look is logged. No database here, so the tests use it directly.
import { isoDay } from "./crewCore.ts";

export type PrivateDetails = {
  dateOfBirth: string | null;
  niNumber: string | null;
  passportNumber: string | null;
  passportNationality: string | null;
  passportExpiry: string | null;
  medical: string | null;
  diet: string | null;
  kinName: string | null;
  kinRelationship: string | null;
  kinPhone: string | null;
};
export const EMPTY_PRIVATE: PrivateDetails = {
  dateOfBirth: null, niNumber: null, passportNumber: null, passportNationality: null, passportExpiry: null,
  medical: null, diet: null, kinName: null, kinRelationship: null, kinPhone: null,
};
export const PRIVATE_LABELS: Record<keyof PrivateDetails, string> = {
  dateOfBirth: "date of birth", niNumber: "NI number", passportNumber: "passport number", passportNationality: "nationality",
  passportExpiry: "passport expiry", medical: "medical", diet: "diet", kinName: "next of kin", kinRelationship: "next of kin relationship", kinPhone: "next of kin phone",
};
/** What the PM of one of their jobs sees. */
export const MEDICAL_KEYS = ["medical", "diet"] as const;

export type PrivateAccess = "all" | "medical" | "none";

/** Who sees what: admins (directors) and named Finance people everything; their job's PM medical and diet. */
export function privateAccess(u: { role: string; id: number }, namedViewers: number[], isTheirPm: boolean): PrivateAccess {
  if (u.role === "admin" || namedViewers.includes(u.id)) return "all";
  return isTheirPm ? "medical" : "none";
}

/** UK National Insurance number: two letters, six digits, A–D. Stored without spaces, upper case. */
export function cleanNi(v: string): string | null {
  const s = v.replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|KN|NK|NT|TN|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]$/.test(s) ? s : null;
}
export const showNi = (s: string | null) => (s && s.length === 9 ? `${s.slice(0, 2)} ${s.slice(2, 4)} ${s.slice(4, 6)} ${s.slice(6, 8)} ${s.slice(8)}` : s);

/** The saved details as read back (any missing or odd value is blank). */
export function readPrivate(json: string | null | undefined): PrivateDetails {
  let raw: Record<string, unknown> = {};
  try { raw = JSON.parse(json ?? "{}") ?? {}; } catch { /* blank */ }
  const out = { ...EMPTY_PRIVATE };
  for (const k of Object.keys(EMPTY_PRIVATE) as (keyof PrivateDetails)[]) out[k] = typeof raw[k] === "string" && raw[k] ? (raw[k] as string) : null;
  return out;
}

const LIMITS: Partial<Record<keyof PrivateDetails, number>> = { medical: 1000, diet: 300, passportNumber: 20, passportNationality: 40, kinName: 80, kinRelationship: 40, kinPhone: 30 };

/** Applies changes sent from the form to what's saved. Returns the new details and which fields changed. */
export function applyPrivate(before: PrivateDetails, body: Record<string, unknown>, today = new Date()):
  { details: PrivateDetails; changed: (keyof PrivateDetails)[] } | { error: string } {
  const next = { ...before };
  for (const k of Object.keys(EMPTY_PRIVATE) as (keyof PrivateDetails)[]) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v == null || (typeof v === "string" && !v.trim())) { next[k] = null; continue; }
    if (typeof v !== "string") return { error: `The ${PRIVATE_LABELS[k]} isn't right` };
    const t = v.trim();
    if (k === "dateOfBirth" || k === "passportExpiry") {
      const d = isoDay(t);
      if (!d) return { error: `The ${PRIVATE_LABELS[k]} isn't a real date` };
      if (k === "dateOfBirth" && (d > today.toISOString().slice(0, 10) || d < "1900-01-01")) return { error: "The date of birth isn't right" };
      next[k] = d;
    } else if (k === "niNumber") {
      const ni = cleanNi(t);
      if (!ni) return { error: "That isn't a UK National Insurance number (like AB 12 34 56 C)" };
      next[k] = ni;
    } else {
      next[k] = t.slice(0, LIMITS[k] ?? 200);
    }
  }
  const changed = (Object.keys(EMPTY_PRIVATE) as (keyof PrivateDetails)[]).filter(k => next[k] !== before[k]);
  return { details: next, changed };
}

/** Just the medical and diet parts, for a job's PM. */
export const medicalOnly = (d: PrivateDetails) => ({ medical: d.medical, diet: d.diet });
