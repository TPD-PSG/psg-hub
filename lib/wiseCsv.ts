// Wise batch payments (6 Dec 2026): supplier bank details checks, and the "Send to bank accounts"
// CSV that Wise Business takes (Batch payments, GBP to GBP). The header row is Wise's own template,
// word for word. No database here, so tests call it directly.

export const WISE_HEADER = ["name", "recipientEmail", "paymentReference", "referenceNumber", "receiverType", "amountCurrency", "amount", "sourceCurrency", "targetCurrency", "sortCode", "accountNumber"] as const;
export const RECEIVER_TYPES = ["BUSINESS", "PERSON"] as const;
export type ReceiverType = (typeof RECEIVER_TYPES)[number];

/** A UK sort code as 6 digits ("12-34-56", "12 34 56" and "123456" all work), else null. */
export function normSortCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(d) ? d : null;
}
/** A UK account number as 8 digits (spaces allowed), else null. */
export function normAccountNumber(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.replace(/\s/g, "");
  return /^\d{8}$/.test(d) ? d : null;
}
export const showSortCode = (s: string) => `${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`;
/** Only the last 4 digits, for lists and notifications. */
export const maskAccount = (a: string) => `••••${a.slice(-4)}`;

/** Checks what Finance typed. Returns the clean details, or what's wrong. */
export function checkBank(b: { accountName?: unknown; sortCode?: unknown; accountNumber?: unknown; receiverType?: unknown }) {
  const accountName = typeof b.accountName === "string" ? b.accountName.trim().replace(/\s+/g, " ") : "";
  if (!accountName) return { error: "Put in the name on their bank account" };
  if (accountName.length > 140) return { error: "The account name is too long" };
  const sortCode = normSortCode(b.sortCode);
  if (!sortCode) return { error: "The sort code should be 6 numbers, like 12-34-56" };
  const accountNumber = normAccountNumber(b.accountNumber);
  if (!accountNumber) return { error: "The account number should be 8 numbers" };
  const receiverType = (RECEIVER_TYPES as readonly string[]).includes(String(b.receiverType)) ? (b.receiverType as ReceiverType) : "BUSINESS";
  return { bank: { accountName, sortCode, accountNumber, receiverType } };
}

/**
 * The payments for one supplier (11 Dec 2026): one per invoice, each with the supplier's own invoice
 * number as the reference, so they can match each payment to its invoice. UK payments allow 18
 * characters. An invoice with no number is referenced by the run. If a credit note is among them, the
 * supplier gets one payment for the lot (a payment can't be negative), referencing the run.
 */
export function wisePayments(lines: { reference: string | null; amount: number }[], run: number | string): { reference: string; amount: number }[] {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9 /.-]/g, "").replace(/\s+/g, " ").trim().slice(0, 18).trim();
  // "PSG PAY RUN 4", or with a run code (18 Dec 2026) "TWS PAY RUN 4"
  const byRun = (typeof run === "number" ? `PSG PAY RUN ${run}` : clean(run.replace(/^(\S+)\s+(\d+)$/, "$1 PAY RUN $2"))).slice(0, 18);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (lines.some(l => l.amount < 0)) {
    const total = r2(lines.reduce((t, l) => t + l.amount, 0));
    return total > 0 ? [{ reference: byRun, amount: total }] : [];
  }
  return lines.filter(l => l.amount > 0).map(l => ({ reference: (l.reference && clean(l.reference)) || byRun, amount: r2(l.amount) }));
}

/** For a remittance (18 Dec 2026, Toby: the payment ref should be "whatever it is going to be as it arrives in
 *  their bank"): the reference each invoice's money arrives under, exactly as the Wise file sends it. */
export function bankRefs(lines: { reference: string | null; amount: number }[], run: number | string): string[] {
  if (lines.some(l => l.amount < 0)) { const one = wisePayments(lines, run)[0]?.reference ?? ""; return lines.map(() => one); }
  return lines.map(l => wisePayments([{ reference: l.reference, amount: Math.max(Math.abs(Number(l.amount) || 0), 0.01) }], run)[0]?.reference ?? "");
}

// A spreadsheet treats a cell starting = + - @ as a formula: put a ' in front of those
const cell = (v: string) => {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export type WiseRow = { name: string; email?: string | null; reference: string; receiverType: ReceiverType; amount: number; sortCode: string; accountNumber: string };

/** The CSV Wise takes: one payment per row, pounds from our GBP balance to their UK account. */
export function buildWiseCsv(rows: WiseRow[]) {
  const lines = [WISE_HEADER.join(",")];
  for (const r of rows) {
    lines.push([
      cell(r.name), cell(r.email ?? ""), cell(r.reference), "", r.receiverType, "source", r.amount.toFixed(2), "GBP", "GBP", r.sortCode, r.accountNumber,
    ].join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
