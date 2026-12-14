import { run } from "./lib.mjs";
import { alertsFrom } from "../lib/homeAlertsCore.ts";

// The alerts strip on Home (14 Dec 2026)
export default () => run("home-alerts", async ({ users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const none = { overspends: 0, overspendHref: null, renewalsLate: 0, renewalsDue: 0, renewalsHref: "/compliance", certsLate: 0, certsDue: 0, importsFailing: [], reportsNotImported: 0 };
  ok(alertsFrom(none).length === 0, "nothing wrong, no strip");
  const a = alertsFrom({ ...none, overspends: 2, overspendHref: "/productions/5?section=budget", renewalsDue: 1, certsLate: 1, certsDue: 3, importsFailing: ["Invoice import"], reportsNotImported: 1 });
  ok(a.map(x => x.key).join() === "overspends,renewals,certs,imports,reports", "overspends, renewals, certs then imports, in that order");
  ok(a[0].text === "2 budget lines over" && a[0].href === "/productions/5?section=budget" && a[0].tone === "bad", "overspends link to the show's budget");
  ok(a[1].text === "1 renewal due" && a[1].tone === "warn", "renewals only due are amber");
  ok(a[2].text === "1 cert run out, 3 certs running out" && a[2].tone === "bad", "certs say how many have run out and are running out");
  ok(a[3].text === "Not importing: Invoice import" && a[3].href === "/admin/settings", "a failing import names the job and links to Hub Settings");
  ok(a[4].text === "1 show report didn't import", "show reports that didn't import are counted");
  const [, , member, admin] = users;
  for (const [who, u] of [["an admin", admin], ["a member", member]]) {
    const r = await (await login(u.email))("/?all=1");
    const html = r.status === 200 ? await r.text() : "";
    ok(r.status === 200 && !html.includes("Application error"), `Home still loads for ${who} (${r.status})`);
  }
});

