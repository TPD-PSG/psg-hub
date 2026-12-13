// Companies House look-up (13 Dec 2026): find a UK company by name or number and get its registered office,
// to fill a new client's or supplier's billing details. Uses the free Public Data API with a REST key
// (COMPANIES_HOUSE_API_KEY, set on the live server). No key: the look-up is simply off.
const BASE = "https://api.company-information.service.gov.uk";

export type ChAddress = { premises?: string; address_line_1?: string; address_line_2?: string; locality?: string; region?: string; postal_code?: string; country?: string; po_box?: string; care_of?: string };
export type ChCompany = { number: string; name: string; status: string; address: string; created: string | null };

export const companiesHouseOn = () => !!process.env.COMPANIES_HOUSE_API_KEY;

/** The registered office as address lines: "2 Stage Lane\nBristol\nBS1 4DJ" (premises joined to the first line). */
export function addressText(a: ChAddress | null | undefined): string {
  if (!a) return "";
  const first = [a.premises, a.address_line_1].filter(Boolean).join(" ").trim();
  const lines = [a.care_of ? `c/o ${a.care_of}` : "", a.po_box ? `PO Box ${a.po_box}` : "", first, a.address_line_2, a.locality, a.region, a.postal_code,
    a.country && !/^(united kingdom|england|wales|scotland|northern ireland|uk)$/i.test(a.country) ? a.country : ""];
  return lines.map(l => (l ?? "").trim()).filter(Boolean).join("\n");
}

/** Companies House writes names in capitals: "HACKNEY EMPIRE LIMITED" → "Hackney Empire Limited" (LTD, PLC, LLP and UK stay capitals). */
export function niceName(n: string): string {
  return n.toLowerCase().replace(/\b([a-z])([a-z'’]*)/g, (_, f: string, r: string) => f.toUpperCase() + r)
    .replace(/\b(Ltd|Plc|Llp|Uk|Cic|Lp)\b/g, w => w.toUpperCase());
}

async function get(path: string): Promise<unknown> {
  const key = process.env.COMPANIES_HOUSE_API_KEY;
  if (!key) throw new Error("off");
  const r = await fetch(BASE + path, { headers: { Authorization: "Basic " + Buffer.from(key + ":").toString("base64"), Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Companies House answered ${r.status}`);
  return r.json();
}

type SearchItem = { title?: string; company_number?: string; company_status?: string; address?: ChAddress; date_of_creation?: string };
export function searchItems(j: unknown): ChCompany[] {
  const items = ((j as { items?: SearchItem[] } | null)?.items ?? []);
  return items.filter(i => i.company_number && i.title).map(i => ({ number: i.company_number!, name: niceName(i.title!), status: i.company_status ?? "", address: addressText(i.address), created: i.date_of_creation ?? null }));
}

/** Up to 8 companies matching a name, or the one with that number. */
export async function searchCompanies(q: string): Promise<ChCompany[]> {
  return searchItems(await get(`/search/companies?q=${encodeURIComponent(q)}&items_per_page=8`));
}

/** One company's current name and registered office, by number. */
export async function companyProfile(number: string): Promise<ChCompany | null> {
  const j = await get(`/company/${encodeURIComponent(number)}`) as { company_name?: string; company_number?: string; company_status?: string; registered_office_address?: ChAddress; date_of_creation?: string } | null;
  if (!j?.company_number) return null;
  return { number: j.company_number, name: niceName(j.company_name ?? ""), status: j.company_status ?? "", address: addressText(j.registered_office_address), created: j.date_of_creation ?? null };
}
