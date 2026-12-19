// Marketing › Mailing list (19 Dec 2026): the whole PSG list in one place, the parts with no database. Toby asked
// for one place to see it, with the Apps section as a whole and a download. Adding, changing and erasing people stays
// in Marketing › Email, Google & reviews.
import { brandIdsOf, canReceive, consentLabel } from "./marketingEmailCore.ts";

export type ListContact = { id: number; email: string; name: string | null; organisation: string | null; brandIds: string; consentSource: string; consentNote: string | null; consentAt: Date | string | null; confirmedAt: Date | string | null; unsubscribedAt: Date | string | null; createdAt: Date | string };
export type ListBrand = { id: number; name: string; isApp: boolean };
export type ListState = "subscribed" | "waiting" | "unsubscribed";
export type ListFilter = { section: string; status: string; source: string; q: string };

export const stateOf = (c: Pick<ListContact, "confirmedAt" | "unsubscribedAt">): ListState => (c.unsubscribedAt ? "unsubscribed" : c.confirmedAt ? "subscribed" : "waiting");
export const STATE_LABEL: Record<ListState, string> = { subscribed: "Getting emails", waiting: "Waiting to confirm", unsubscribed: "Unsubscribed" };

/** A filter from the page's address: section = all | psg | apps | a brand id. */
export function listFilter(sp: { get(k: string): string | null }): ListFilter {
  const section = sp.get("section") ?? "all";
  const status = sp.get("status") ?? "subscribed";
  return {
    section: ["all", "psg", "apps"].includes(section) || /^\d+$/.test(section) ? section : "all",
    status: ["subscribed", "waiting", "unsubscribed", "all"].includes(status) ? status : "subscribed",
    source: (sp.get("source") ?? "").slice(0, 40),
    q: (sp.get("q") ?? "").trim().toLowerCase().slice(0, 100),
  };
}

/** Does this person match? The section looks at what they've ticked (the brands this person may see only). */
export function matches(c: ListContact, f: ListFilter, brands: ListBrand[]): boolean {
  if (f.status !== "all" && stateOf(c) !== f.status) return false;
  if (f.source && c.consentSource !== f.source) return false;
  if (f.q && ![c.email, c.name, c.organisation].some(x => x?.toLowerCase().includes(f.q))) return false;
  const ticks = brandIdsOf(c.brandIds);
  if (f.section === "psg") return brands.some(b => !b.isApp && ticks.includes(b.id));
  if (f.section === "apps") return brands.some(b => b.isApp && ticks.includes(b.id));
  if (f.section !== "all") return ticks.includes(Number(f.section));
  return true;
}

const DAY = 86400e3;

/** The numbers at the top: by state, PSG news and Apps as a whole, each brand, and how people joined. "Getting" counts
 *  only people a newsletter would really reach; "new" is joined in the last 30 days. */
export function listSummary(all: ListContact[], brands: ListBrand[], now = Date.now()) {
  const getting = all.filter(c => stateOf(c) === "subscribed");
  const reaches = (c: ListContact, list: ListBrand[]) => list.some(b => canReceive(c, b.id));
  const recent = (c: ListContact) => now - new Date(c.consentAt ?? c.createdAt).getTime() <= 30 * DAY;
  const psg = brands.filter(b => !b.isApp), apps = brands.filter(b => b.isApp);
  const sources = new Map<string, number>();
  for (const c of getting) sources.set(c.consentSource, (sources.get(c.consentSource) ?? 0) + 1);
  return {
    getting: getting.length,
    waiting: all.filter(c => stateOf(c) === "waiting").length,
    unsubscribed: all.filter(c => stateOf(c) === "unsubscribed").length,
    newThisMonth: getting.filter(recent).length,
    psg: getting.filter(c => reaches(c, psg)).length,
    apps: getting.filter(c => reaches(c, apps)).length,
    brands: brands.map(b => ({ id: b.id, name: b.name, isApp: b.isApp, count: getting.filter(c => canReceive(c, b.id)).length, newThisMonth: getting.filter(c => canReceive(c, b.id) && recent(c)).length })),
    sources: [...sources].map(([source, count]) => ({ source, label: consentLabel(source), count })).sort((a, b) => b.count - a.count),
  };
}

/** A spreadsheet cell: quoted, and a leading = + - @ made harmless so Excel doesn't run it as a formula. */
const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const date = (d: Date | string | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/** The download: one row per person, their ticks under PSG news and Apps by name. */
export function listCsv(rows: ListContact[], brands: ListBrand[]): string {
  const name = new Map(brands.map(b => [b.id, b]));
  const head = ["Email", "Name", "Organisation", "Status", "PSG news", "Apps", "How they joined", "Note", "Agreed on", "Confirmed on", "Unsubscribed on"];
  const lines = rows.map(c => {
    const ticks = brandIdsOf(c.brandIds).map(id => name.get(id)).filter((b): b is ListBrand => !!b);
    return [c.email, c.name, c.organisation, STATE_LABEL[stateOf(c)], ticks.filter(b => !b.isApp).map(b => b.name).join("; "), ticks.filter(b => b.isApp).map(b => b.name).join("; "), consentLabel(c.consentSource), c.consentNote, date(c.consentAt), date(c.confirmedAt), date(c.unsubscribedAt)].map(cell).join(",");
  });
  return "\uFEFF" + [head.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
}
