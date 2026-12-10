// Reading a supplier's bank details off their invoice (10 Dec 2026). AI reads the PDF or photo; this
// tidies what it found. Anything that isn't a proper UK sort code or account number comes back empty,
// so nothing is guessed: Finance checks the result and presses Save themselves.
import { normAccountNumber, normSortCode } from "./wiseCsv.ts";

export type BankRead = { accountName: string | null; sortCode: string | null; accountNumber: string | null; iban: string | null };

/** Tidies what the AI read. Sort code as 12-34-56, account number as 8 numbers, or null. */
export function tidyBankRead(raw: Partial<Record<keyof BankRead, unknown>> | null | undefined): BankRead {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, 140) : null);
  const sc = normSortCode(raw?.sortCode);
  const iban = str(raw?.iban)?.replace(/\s+/g, "").toUpperCase() ?? null;
  return {
    accountName: str(raw?.accountName),
    sortCode: sc ? `${sc.slice(0, 2)}-${sc.slice(2, 4)}-${sc.slice(4, 6)}` : null,
    accountNumber: normAccountNumber(raw?.accountNumber),
    iban: iban && /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban) ? iban : null,
  };
}

/** True when the invoice shows different numbers from the ones already saved: a warning sign of invoice fraud. */
export function differsFromSaved(read: BankRead, saved: { sortCode: string; accountNumber: string } | null) {
  if (!saved || !read.sortCode || !read.accountNumber) return false;
  return normSortCode(read.sortCode) !== normSortCode(saved.sortCode) || read.accountNumber !== normAccountNumber(saved.accountNumber);
}
