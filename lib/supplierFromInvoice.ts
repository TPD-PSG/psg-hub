// A new supplier from their invoice (10 Dec 2026). When an emailed invoice is from someone who isn't in
// the Supplier Register, AI reads their details off it (name, address, contacts, VAT and company numbers,
// bank details) and Finance checks them on the Emailed in screen; filing the invoice adds the supplier.
// This file only tidies and checks: nothing here guesses, and no database, so the tests can load it.
import { SUPPLIER_CATEGORIES, nameKey } from "./supplierName.ts";
import { tidyBankRead, type BankRead } from "./bankFromInvoice.ts";
import { checkBank } from "./wiseCsv.ts";

export type SupplierProposal = {
  name: string; category: string; contactName: string | null; email: string | null; phone: string | null;
  website: string | null; address: string | null; vatNumber: string | null; companyNumber: string | null;
  termsDays: number | null; bank: BankRead;
};

const str = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().replace(/[ \t]+/g, " ").slice(0, max) : null);
const email = (v: unknown) => { const s = str(v)?.toLowerCase() ?? null; return s && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(s) ? s : null; };
const web = (v: unknown) => { const s = str(v); if (!s || !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(s)) return null; return /^https?:\/\//i.test(s) ? s : `https://${s}`; };

/** Days between invoice date and due date, if it looks like real terms (1 to 120 days). */
export function termsFrom(issue: Date | string | null | undefined, due: Date | string | null | undefined) {
  if (!issue || !due) return null;
  const d = Math.round((new Date(due).getTime() - new Date(issue).getTime()) / 86_400_000);
  return d >= 1 && d <= 120 ? d : null;
}

/** Tidies what the AI read. The invoice's own name wins only if the AI found none. */
export function tidyProposal(raw: Record<string, unknown> | null | undefined, inv: { supplier: string | null; fromAddress: string | null; issueDate: Date | string | null; dueDate: Date | string | null }): SupplierProposal {
  const r = raw ?? {};
  const cat = str(r.category)?.toLowerCase() ?? "";
  return {
    name: str(r.name) ?? str(inv.supplier) ?? "",
    category: (SUPPLIER_CATEGORIES as readonly string[]).includes(cat) ? cat : "other",
    contactName: str(r.contactName),
    email: email(r.email) ?? email(inv.fromAddress),
    phone: str(r.phone, 40),
    website: web(r.website),
    address: str(r.address, 400),
    vatNumber: str(r.vatNumber, 30),
    companyNumber: str(r.companyNumber, 30),
    termsDays: termsFrom(inv.issueDate, inv.dueDate),
    bank: tidyBankRead(r as Partial<Record<keyof BankRead, unknown>>),
  };
}

/** Register suppliers that are probably the same company (so Finance can link instead of adding twice). */
const strip = (s: string) => nameKey(s.replace(/\((uk|gb|england|london)\)/gi, ""));

export function nearSuppliers<T extends { id: number; name: string }>(name: string, list: T[]): T[] {
  const k = strip(name);
  if (k.length < 4) return [];
  return list.filter(s => { const o = strip(s.name); return o.length >= 4 && (o === k || o.includes(k) || k.includes(o)); }).slice(0, 5);
}

/** Checks a proposal sent back from the screen (Finance may have changed it) before it's saved. */
export function checkProposal(b: unknown): { supplier: Omit<SupplierProposal, "bank" | "vatNumber" | "companyNumber"> & { notes: string | null }; bank: { accountName: string; sortCode: string; accountNumber: string; receiverType: string } | null } | { error: string } {
  if (!b || typeof b !== "object") return { error: "Fill in the new supplier" };
  const x = b as Record<string, unknown>;
  const name = str(x.name);
  if (!name) return { error: "Give the new supplier a name" };
  const terms = x.termsDays === "" || x.termsDays == null ? null : Number(x.termsDays);
  if (terms !== null && !(Number.isInteger(terms) && terms >= 0 && terms <= 365)) return { error: "Payment terms should be a number of days" };
  const cat = str(x.category) ?? "other";
  const notes = [str(x.vatNumber, 30) && `VAT reg ${str(x.vatNumber, 30)}`, str(x.companyNumber, 30) && `Company reg ${str(x.companyNumber, 30)}`, str(x.notes, 300)].filter(Boolean).join(" · ") || null;
  let bank = null;
  const bk = (x.bank ?? {}) as Record<string, unknown>;
  if (["sortCode", "accountNumber"].some(k => str(bk[k]))) {
    const c = checkBank({ accountName: str(bk.accountName) ?? name, sortCode: bk.sortCode, accountNumber: bk.accountNumber, receiverType: bk.receiverType ?? "BUSINESS" });
    if ("error" in c) return { error: `Bank details: ${c.error}` };
    bank = c.bank;
  }
  return {
    supplier: {
      name, category: (SUPPLIER_CATEGORIES as readonly string[]).includes(cat) ? cat : "other",
      contactName: str(x.contactName), email: email(x.email), phone: str(x.phone, 40), website: web(x.website), address: str(x.address, 400),
      termsDays: terms, notes,
    },
    bank,
  };
}

// Free email providers: a gmail address says nothing about which company it is
const FREE_MAIL = new Set(["gmail.com", "googlemail.com", "hotmail.com", "hotmail.co.uk", "outlook.com", "live.com", "live.co.uk", "yahoo.com", "yahoo.co.uk", "icloud.com", "me.com", "aol.com", "btinternet.com", "sky.com", "virginmedia.com", "protonmail.com", "proton.me"]);
const domainOf = (e: string | null | undefined) => { const d = e?.toLowerCase().split("@")[1]?.trim(); return d && !FREE_MAIL.has(d) ? d : null; };
const webDomain = (w: string | null | undefined) => w ? w.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0] : null;

/**
 * Which register supplier an invoice is from, without asking (10 Dec 2026). In order: the same name
 * (ignoring Ltd, (UK), punctuation), then the exact email it came from, then their email or website
 * domain. Only a single clear answer counts; two possibles means Finance picks.
 */
export function matchSupplier<T extends { id: number; name: string; email: string | null; website: string | null }>(
  inv: { supplier: string | null; fromAddress: string | null }, list: T[],
): { supplier: T; why: string } | null {
  const one = (hits: T[], why: string) => (hits.length === 1 ? { supplier: hits[0], why } : null);
  const k = inv.supplier ? strip(inv.supplier) : "";
  if (k.length >= 3) { const m = one(list.filter(s => strip(s.name) === k), "same name"); if (m) return m; }
  const from = inv.fromAddress?.toLowerCase().trim() || null;
  if (from) { const m = one(list.filter(s => s.email?.toLowerCase().trim() === from), "the email it came from"); if (m) return m; }
  const dom = domainOf(from);
  if (dom) {
    const m = one(list.filter(s => domainOf(s.email) === dom || webDomain(s.website) === dom), `their email domain (${dom})`);
    if (m) return m;
  }
  return null;
}
