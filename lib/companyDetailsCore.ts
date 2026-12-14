// Company details (14 Dec 2026): checks on what's typed, and bank details shown masked. Pure, so the
// test runs it without a server.

export type DetailsIn = Record<string, unknown>;
export type DetailsData = {
  legalName: string | null; companyNumber: string | null; vatNumber: string | null; registeredAddress: string | null;
  documentAddress: string | null; phone: string | null; email: string | null; website: string | null;
};

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export function cleanDetails(b: DetailsIn): { data: DetailsData } | { error: string } {
  const companyNumber = text(b.companyNumber, 20)?.toUpperCase().replace(/\s+/g, "") ?? null;
  // UK company numbers: 8 characters, digits or two letters then six digits (SC, NI, OC…)
  if (companyNumber && !/^([0-9]{8}|[A-Z]{2}[0-9]{6})$/.test(companyNumber)) return { error: "A company number is 8 characters, like 01234567 or SC123456" };
  const vatRaw = text(b.vatNumber, 20)?.toUpperCase().replace(/\s+/g, "") ?? null;
  const vatNumber = vatRaw?.replace(/^GB/, "") ?? null;
  // UK VAT numbers: 9 digits (or 12 for a branch), shown as GB 123 4567 89
  if (vatNumber && !/^([0-9]{9}|[0-9]{12})$/.test(vatNumber)) return { error: "A VAT number is 9 digits, like GB 123 4567 89" };
  const email = text(b.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email address doesn't look right" };
  let website = text(b.website, 200);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(website)) return { error: "That website doesn't look right" };
  return { data: {
    legalName: text(b.legalName, 200), companyNumber,
    vatNumber: vatNumber ? `GB ${vatNumber.slice(0, 3)} ${vatNumber.slice(3, 7)} ${vatNumber.slice(7)}`.trim() : null,
    registeredAddress: text(b.registeredAddress, 300), documentAddress: text(b.documentAddress, 300),
    phone: text(b.phone, 40), email, website,
  } };
}

/** Bank details shown on Company details: enough to recognise the account, not to copy it. */
export function maskBank(b: { accountName: string | null; sortCode: string | null; accountNumber: string | null; iban: string | null }) {
  const tail = (s: string | null, n: number) => (s ? `••••${s.replace(/\s+/g, "").slice(-n)}` : null);
  return { accountName: b.accountName, sortCode: b.sortCode, accountNumber: tail(b.accountNumber, 4), iban: tail(b.iban, 4), set: !!(b.accountNumber || b.iban) };
}
