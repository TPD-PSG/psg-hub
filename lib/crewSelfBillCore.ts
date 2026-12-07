// Replacing TeamTrack, stage 4b part 2 (7 Dec 2026): the self-billing agreement. PSG makes crew
// members' invoices for them (self-billing), which HMRC allows only with a signed agreement. The
// wording is the accountant's, kept as a setting (admins and Finance change it); each crew member signs
// it in the crew app, saying whether they're VAT-registered; it's reviewed every 12 months, and a new
// wording needs signing again. Only signed crew go on a self-bill run. No database here.
import { createHash } from "crypto";

export const WORDING_KEY = "crewSelfBillWording";
export const REVIEW_MONTHS = 12;
export const WARN_DAYS = 30;
export const MAX_WORDING = 20_000;

/** A short fingerprint of the wording, so a change means signing again. */
export const wordingVersion = (text: string) => createHash("sha256").update(text.trim().replace(/\r\n/g, "\n")).digest("hex").slice(0, 16);

export function reviewDue(signedAt: Date): Date {
  const d = new Date(signedAt);
  d.setUTCMonth(d.getUTCMonth() + REVIEW_MONTHS);
  return d;
}

export type AgreementState = "no_wording" | "unsigned" | "new_wording" | "review_due" | "signed";
export const STATE_LABEL: Record<AgreementState, string> = {
  no_wording: "Waiting for the wording", unsigned: "Not signed", new_wording: "New wording to sign", review_due: "Due for renewal", signed: "Signed",
};

/**
 * Where someone's agreement is: signed (and current), due for renewal (12 months on), signed an older
 * wording, never signed, or there's no wording yet. `canBill` when they can go on a self-bill run
 * (signed, or due for renewal but not yet past it).
 */
export function agreementState(a: { wordingVersion: string; signedAt: Date } | null, current: string | null, today = new Date()) {
  if (!current) return { state: "no_wording" as const, canBill: false, due: null as string | null };
  if (!a) return { state: "unsigned" as const, canBill: false, due: null };
  const due = reviewDue(a.signedAt);
  const dueIso = due.toISOString().slice(0, 10);
  if (a.wordingVersion !== current) return { state: "new_wording" as const, canBill: false, due: dueIso };
  if (today >= due) return { state: "review_due" as const, canBill: false, due: dueIso };
  const soon = (due.getTime() - today.getTime()) / 86_400_000 <= WARN_DAYS;
  return { state: soon ? "review_due" as const : "signed" as const, canBill: true, due: dueIso };
}

/** A UK VAT number: GB and 9 (or 12) digits, spaces ignored. */
export const isVatNumber = (v: string) => /^(GB)?(\d{9}|\d{12})$/.test(v.replace(/\s+/g, "").toUpperCase());

/** Check a signature: their full name, the tick, and VAT (with the number if registered). */
export function readSignature(b: Record<string, unknown>, crewName: string): { data: { name: string; vatRegistered: boolean; vatNumber: string | null } } | { error: string } {
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  if (name.length < 3 || !name.includes(" ")) return { error: "Type your full name to sign" };
  const first = crewName.trim().split(/\s+/)[0]?.toLowerCase();
  if (first && !name.toLowerCase().includes(first)) return { error: `Sign with your own name (we have you as ${crewName})` };
  if (b.agree !== true) return { error: "Tick to say you agree" };
  if (typeof b.vatRegistered !== "boolean") return { error: "Say whether you're VAT-registered" };
  let vatNumber: string | null = null;
  if (b.vatRegistered) {
    const raw = typeof b.vatNumber === "string" ? b.vatNumber : "";
    if (!isVatNumber(raw)) return { error: "Put your VAT number, like GB123456789" };
    const digits = raw.replace(/\s+/g, "").toUpperCase().replace(/^GB/, "");
    vatNumber = `GB${digits}`;
  }
  return { data: { name, vatRegistered: b.vatRegistered, vatNumber } };
}
