// The alerts strip on Home (14 Dec 2026): one short line of what's gone wrong or is running out, each
// linking to where it's dealt with. Pure, so the test runs it without a server.

export type AlertCounts = {
  overspends: number; overspendHref: string | null; // budget lines over on shows they're on
  renewalsLate: number; renewalsDue: number; renewalsHref: string; // compliance items they look after + their own tickets
  certsLate: number; certsDue: number; // (admins) anyone's training and tickets
  importsFailing: string[]; reportsNotImported: number; // (admins) import jobs failing or late; show reports that didn't import
};
export type HomeAlert = { key: string; tone: "bad" | "warn"; text: string; href: string };

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

export function alertsFrom(c: AlertCounts): HomeAlert[] {
  const out: HomeAlert[] = [];
  if (c.overspends) out.push({ key: "overspends", tone: "bad", text: `${n(c.overspends, "budget line")} over`, href: c.overspendHref ?? "/productions" });
  if (c.renewalsLate || c.renewalsDue) out.push({ key: "renewals", tone: c.renewalsLate ? "bad" : "warn", href: c.renewalsHref,
    text: [c.renewalsLate ? `${n(c.renewalsLate, "renewal")} overdue` : "", c.renewalsDue ? `${n(c.renewalsDue, "renewal")} due` : ""].filter(Boolean).join(", ") });
  if (c.certsLate || c.certsDue) out.push({ key: "certs", tone: c.certsLate ? "bad" : "warn", href: "/health-safety/training",
    text: [c.certsLate ? `${n(c.certsLate, "cert")} run out` : "", c.certsDue ? `${n(c.certsDue, "cert")} running out` : ""].filter(Boolean).join(", ") });
  if (c.importsFailing.length) out.push({ key: "imports", tone: "bad", href: "/admin/settings", text: `Not importing: ${c.importsFailing.join(", ")}` });
  if (c.reportsNotImported) out.push({ key: "reports", tone: "warn", href: "/admin/settings", text: `${n(c.reportsNotImported, "show report")} didn't import` });
  return out;
}
