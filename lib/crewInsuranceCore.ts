// Public liability insurance typed by the crew member themselves (8 Dec 2026, Toby: required for
// everyone, details + a copy of the certificate, renewed in the crew app). No database here.
import { isoDay } from "./crewCore.ts";

export type InsuranceInput = { provider: string; policyNo: string; coverType: string; expiresAt: string };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Checks what they typed. All four are needed, and it mustn't have run out already. */
export function readInsurance(b: Record<string, unknown> | null | undefined, today = new Date().toISOString().slice(0, 10)): { insurance: InsuranceInput } | { error: string } {
  const provider = text(b?.provider, 80);
  if (!provider) return { error: "Add who your insurance is with" };
  const policyNo = text(b?.policyNo, 60);
  if (!policyNo) return { error: "Add your insurance policy number" };
  const coverType = text(b?.coverType, 60);
  if (!coverType) return { error: "Add how much your insurance covers, e.g. £5 million" };
  const expiresAt = isoDay(b?.expiresAt);
  if (!expiresAt) return { error: "Add the date your insurance runs out" };
  if (expiresAt < today) return { error: "That insurance has already run out: add your current one" };
  return { insurance: { provider, policyNo, coverType, expiresAt } };
}

/** Is there insurance on file that's still in date? Then the details link doesn't ask again. */
export const insuranceInDate = (expiry: Date | string | null | undefined, today = new Date().toISOString().slice(0, 10)) =>
  !!expiry && (typeof expiry === "string" ? expiry : expiry.toISOString()).slice(0, 10) >= today;
