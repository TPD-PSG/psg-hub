// Supplier import from a Sage 50 supplier list (10 Dec 2026). Reads a CSV exported from Sage (or any
// spreadsheet with a name column), matches the columns by their headings, and works out which rows are
// new and which are already in the Supplier register. No database here, so the tests can load it.
import { parseCsv } from "./teamtrackImportCore.ts";
import { cleanAccountRef, ACCOUNT_REF_MAX } from "./sageCore.ts";

export const IMPORT_MAX_ROWS = 2000;

/** The headings we understand, matched without case, spaces or punctuation. Sage 50's own names first. */
const ALIASES: Record<string, string[]> = {
  name: ["account name", "name", "supplier name", "supplier", "company name", "company"],
  accountRef: ["account reference", "a/c ref", "a/c reference", "account ref", "account code", "reference", "ref", "a/c"],
  contactName: ["contact name", "contact", "contact person"],
  phone: ["telephone", "telephone 1", "telephone number", "phone", "phone number", "tel"],
  email: ["email", "e-mail", "email address", "e-mail address"],
  website: ["website", "web address", "www", "url"],
  street1: ["street1", "street 1", "address line 1", "address 1", "address1", "address"],
  street2: ["street2", "street 2", "address line 2", "address 2", "address2"],
  town: ["town", "city", "town/city"],
  county: ["county"],
  postcode: ["post code", "postcode", "postal code", "zip"],
  terms: ["payment due days", "terms", "payment terms", "due days", "credit terms", "terms days"],
  nominal: ["default nominal code", "default nominal", "def nom", "nominal code", "nominal"],
  vat: ["vat number", "vat registration number", "vat reg no", "vat no", "vat registration"],
};
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export type ImportedSupplier = {
  line: number; name: string; accountRef: string | null; contactName: string | null; phone: string | null;
  email: string | null; website: string | null; address: string | null; paymentTermsDays: number | null;
  nominal: string | null; notes: string | null;
};
export type ReadResult = { rows: ImportedSupplier[]; skipped: { line: number; why: string }[]; columns: string[]; unused: string[] } | { error: string };

/** Reads the file into suppliers. Rows without a name are skipped and said so. */
export function readSupplierCsv(text: string): ReadResult {
  const all = parseCsv(text);
  if (all.length < 2) return { error: "That file has no suppliers in it. Export the supplier list from Sage as a CSV, with the headings row." };
  const header = all[0].map(h => h.trim());
  const col: Record<string, number> = {};
  const used = new Set<number>();
  for (const [field, names] of Object.entries(ALIASES)) {
    const want = names.map(squash);
    // The earliest alias wins, so "Account Name" beats a later "Name" column
    for (const w of want) {
      const i = header.findIndex((h, idx) => !used.has(idx) && squash(h) === w);
      if (i >= 0) { col[field] = i; used.add(i); break; }
    }
  }
  if (col.name === undefined) return { error: "There's no supplier name column. It needs a heading like \"Account Name\" or \"Name\"." };
  if (all.length - 1 > IMPORT_MAX_ROWS) return { error: `That's ${all.length - 1} rows. Import up to ${IMPORT_MAX_ROWS} at a time.` };
  const cell = (r: string[], f: string) => { const i = col[f]; const v = i === undefined ? "" : (r[i] ?? "").trim(); return v || null; };
  const rows: ImportedSupplier[] = [];
  const skipped: { line: number; why: string }[] = [];
  all.slice(1).forEach((r, k) => {
    const line = k + 2;
    const name = cell(r, "name");
    if (!name) { skipped.push({ line, why: "No name" }); return; }
    const email = cell(r, "email");
    const termsRaw = cell(r, "terms");
    const termsN = termsRaw ? Number((termsRaw.match(/\d+/) ?? [""])[0]) : NaN;
    const nominal = cell(r, "nominal");
    const vat = cell(r, "vat");
    const address = ["street1", "street2", "town", "county", "postcode"].map(f => cell(r, f)).filter(Boolean).join("\n") || null;
    const refRaw = cell(r, "accountRef");
    rows.push({
      line, name: name.slice(0, 200),
      accountRef: refRaw && refRaw.replace(/[^A-Za-z0-9]/g, "").length <= ACCOUNT_REF_MAX ? cleanAccountRef(refRaw) : null,
      contactName: cell(r, "contactName"), phone: cell(r, "phone"),
      email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.toLowerCase() : null,
      website: cell(r, "website"), address,
      paymentTermsDays: Number.isInteger(termsN) && termsN >= 0 && termsN <= 365 ? termsN : null,
      nominal: nominal && /^\d{4,8}$/.test(nominal) ? nominal : null,
      notes: vat ? `VAT number: ${vat}` : null,
    });
  });
  return {
    rows, skipped,
    columns: Object.keys(col),
    unused: header.filter((h, i) => h && !used.has(i)),
  };
}

export const nameKey = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(ltd|limited|plc|llp|the)\b/g, "").replace(/[^a-z0-9]/g, "");

/** Splits the rows into new suppliers and ones already in the register (same Sage code, or same name
 *  ignoring case, "Ltd"/"Limited", "&"/"and" and punctuation). Repeats within the file are skipped too. */
export function planImport(rows: ImportedSupplier[], existing: { id: number; name: string; accountRef: string | null }[]) {
  const byRef = new Map(existing.filter(e => e.accountRef).map(e => [e.accountRef!.toUpperCase(), e]));
  const byName = new Map(existing.map(e => [nameKey(e.name), e]));
  const seenRef = new Set<string>(), seenName = new Set<string>();
  const add: ImportedSupplier[] = [];
  const already: { line: number; name: string; matches: string; by: "code" | "name" }[] = [];
  const repeats: { line: number; name: string }[] = [];
  for (const r of rows) {
    const k = nameKey(r.name) || r.name.toLowerCase();
    const hit = (r.accountRef && byRef.get(r.accountRef)) || null;
    const hitName = byName.get(k) ?? null;
    if (hit) { already.push({ line: r.line, name: r.name, matches: hit.name, by: "code" }); continue; }
    if (hitName) { already.push({ line: r.line, name: r.name, matches: hitName.name, by: "name" }); continue; }
    if (seenName.has(k) || (r.accountRef && seenRef.has(r.accountRef))) { repeats.push({ line: r.line, name: r.name }); continue; }
    seenName.add(k); if (r.accountRef) seenRef.add(r.accountRef);
    add.push(r);
  }
  return { add, already, repeats };
}
