// Sage nominal codes (7 Dec 2026): the plain rules, no database, so pages and tests share them.
// PSG's Sage 50 nominal list (Finance - Documents/PSG Nominal Codes.pdf) is the starting list; Finance can
// rename, hide or add codes in Finance › Invoice settings. Decisions: memory "project_hub_nominal_codes".

export type Nominal = { code: string; name: string; active?: boolean };

/** A nominal code: 4 to 8 digits, as Sage 50 takes them. */
export const goodNominalCode = (v: unknown): v is string => typeof v === "string" && /^\d{4,8}$/.test(v);

/** A code from a form: trimmed, blank = none. Anything that isn't a code is an error (thrown as a message). */
export function readNominal(v: unknown): string | null | { error: string } {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return goodNominalCode(s) ? s : { error: `"${s}" isn't a nominal code: use the 4-digit code from Sage` };
}

/** "7400 Travelling", or just the code when it isn't on the list. */
export function nominalLabel(code: string | null | undefined, list: Nominal[]): string {
  if (!code) return "";
  const n = list.find(x => x.code === code);
  return n ? `${n.code} ${n.name}` : code;
}

/** The codes an expense or invoice line can be coded to: the income and cost codes, not balance-sheet ones. */
export const isPostable = (code: string) => code >= "4000" && code < "9000";

/** Default code for each expense category (Toby, 7 Dec 2026). Finance can change these. */
export const CATEGORY_NOMINAL_DEFAULTS: Record<string, string> = {
  travel: "7400", accommodation: "7402", marketing: "6201", props: "5000", costume: "5000", set: "5000",
  equipment: "7700", catering: "7406", venue: "7700", misc: "6900",
};

/** PSG's Sage 50 nominal list as it stood on 7 Dec 2026. */
export const PSG_NOMINALS: Nominal[] = `
0010 Freehold Property|0011 Leasehold Property|0020 Plant and Machinery|0021 Plant/Machinery Depreciation|0030 Office Equipment
0031 Office Equipment Depreciation|0040 Furniture and Fixtures|0041 Furniture/Fixture Depreciation|0050 Motor Vehicles|0051 Motor Vehicles Depreciation
1001 Stock|1002 Work in Progress|1003 Finished Goods|1004 Raw Materials|1100 Debtors Control Account|1101 Sundry Debtors|1102 Other Debtors
1103 Prepayments|1104 Inter-company Debtors|1105 Provision for credit notes|1106 Provision for doubtful debts|1200 GBP Account|1210 EUR Account
1220 PSG Workshop|1230 PSG Production|1240 PSG Operational|1250 PSG Savings|2100 Creditors Control Account|2101 Sundry Creditors|2102 Other Creditors
2109 Accruals|2110 Corporation Tax|2200 Sales Tax Control Account|2201 Purchase Tax Control Account|2202 VAT Liability|2204 Manual Adjustments
2205 Union OSS Tax Control Account|2206 Non-union OSS Tax Control Account|2207 IOSS Tax Control Account|2210 P.A.Y.E.|2211 National Insurance
2220 Net Wages|2230 Pension Fund|2300 Loans|2301 Directors Loan Accounts (Director 1)|2302 Directors Loan Accounts (Director 2)|2310 Hire Purchase
2330 Mortgages|3000 Ordinary Shares|3010 Preference Shares|3100 Reserves|3101 Undistributed Reserves|3200 Profit and Loss Account
4000 Production Management|4001 Retainer Production Management|4002 Event Management|4003 Event Producing|4004 Workshop|4005 Set Electrics
4006 CNC / Laser Cutting|4007 Local Crewing|4008 Production Staffing|4009 Storage|4010 Management Charges Receivable|4050 Sales|4051 Rentals
4099 Flat Rate - Benefit/Cost|4100 Sales Type D|4101 Sales Type E|4200 Sales of Assets|4400 Credit Charges (Late Payments)|4900 Miscellaneous Income
4901 Royalties Received|4902 Commissions Received|4903 Insurance Claims|4904 Rent Income|4905 Distribution and Carriage|4906 Rechargable Expenses
4910 Expenses|5000 Materials Purchased|5001 Materials Imported|5002 Miscellaneous Purchases|5003 Packaging|5009 Discounts Taken|5100 Carriage
5101 Import Duty|5102 Transport Insurance|5200 Opening Stock|5201 Closing Stock|6000 Productive Labour|6001 Cost of Sales Labour|6002 Sub-Contractors
6010 Production Freelance Labour|6011 Workshop Freelance Labour|6100 Sales Commissions|6200 Sales Promotions|6201 Advertising|6202 Gifts and Samples
6203 P.R. (Literature & Brochures)|6900 Miscellaneous Expenses|7000 Gross Wages|7001 Directors Salaries|7002 Directors Remuneration|7003 Staff Salaries
7004 Wages - Regular|7005 Wages - Casual|7006 Employers N.I. (Non-Directors)|7007 Employers Pensions|7008 Recruitment Expenses|7009 Adjustments
7010 SSP Reclaimed|7011 SMP Reclaimed|7012 Employers N.I. (Directors)|7100 Rent|7102 Water Rates|7103 General Rates|7104 Premises Insurance
7200 Electricity|7201 Gas|7202 Oil|7203 Other Heating Costs|7300 Vehicle Fuel|7301 Vehicle Repairs and Servicing|7302 Vehicle Licences
7303 Vehicle Insurance|7304 Miscellaneous Motor Expenses|7305 Congestion Charges|7306 Mileage Claims|7350 Scale Charges|7400 Travelling|7401 Car Hire
7402 Hotels|7403 U.K. Entertainment|7404 Overseas Entertainment|7405 Overseas Travelling|7406 Subsistence|7500 Printing|7501 Postage and Carriage
7502 Office Stationery|7503 Books etc.|7550 Telephone and Fax|7551 Internet Charges|7552 Computers & Software|7553 Mobile Charges|7600 Legal Fees
7601 Audit Fees|7602 Accountancy Fees|7603 Consultancy Fees|7604 Professional Fees|7605 Management Charges Payable|7606 Software Subscriptions
7700 Equipment Hire|7701 Office Machine Maintenance|7702 Equipment Leasing|7703 Leasing Costs|7800 Repairs and Renewals|7801 Cleaning|7802 Laundry
7803 Premises Expenses|7900 Bank Interest Paid|7901 Bank Charges|7902 Currency Charges|7903 Loan Interest Paid|7904 H.P. Interest|7905 Credit Charges
7906 Exchange Rate Variance|7907 Other Interest Charges|7908 Factoring Charges|8000 Depreciation|8001 Plant/Machinery Depreciation
8002 Furniture/Fitting Depreciation|8003 Vehicle Depreciation|8004 Office Equipment Depreciation|8100 Bad Debt Write Off|8102 Bad Debt Provision
8200 Donations|8201 Subscriptions|8202 Clothing Costs|8203 Training Costs|8204 Insurance|8205 Refreshments|8206 Cash Register Discrepancies
8250 Sundry Expenses|9001 Taxation|9998 Suspense Account|9999 Mispostings Account`
  .split(/[|\n]/).map(s => s.trim()).filter(Boolean).map(s => ({ code: s.slice(0, 4), name: s.slice(5) }));

// ── Sage companies (13 Dec 2026) ─────────────────────────────────────────────────────────────────────
// TWS is its own Sage 50 company: its own nominal list, defaults and export. PSG's book also covers
// Rentals/Crewing and PSG Apps. A company's book is Entity.sageBook.
export type Book = "psg" | "tws";
export const BOOKS: { key: Book; label: string }[] = [{ key: "psg", label: "PSG" }, { key: "tws", label: "TWS" }];
export const readBook = (v: unknown): Book => (v === "tws" ? "tws" : "psg");

/**
 * A nominal list as Sage 50 gives it: its Nominal codes report (PDF text or copied text, "0010 Freehold
 * Property  …") or a CSV export (N/C, Name, …). Returns the codes found, in order, each once.
 */
export function parseSageNominalList(text: string): Nominal[] {
  const out: Nominal[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let code = "", name = "";
    const csv = line.match(/^"?(\d{4,8})"?\s*[,;\t]\s*"?([^",;\t]+)"?/);
    if (csv) { code = csv[1]; name = csv[2]; }
    else {
      const txt = line.match(/^(\d{4,8})\s+(.+?)(?:\s{2,}.*)?$/);
      if (!txt) continue;
      code = txt[1];
      // Sage's report puts Inactive/Debit/Credit after the name: drop trailing figures and "Yes"/"No"
      name = txt[2].replace(/(\s+(-?[\d,]+\.\d{2}|Yes|No))+\s*$/i, "");
    }
    name = name.trim().slice(0, 80);
    if (!goodNominalCode(code) || !name || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, name });
  }
  return out;
}
