// Apps space, New account (13 Dec 2026): who may create accounts in the apps, checking the app's options and
// the staff member's form against them, and the app's replies (untrusted). Plain rules only; no server needed.
export default async () => {
  const results = [];
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { canCreateAppAccounts } = await import("../lib/permissions.ts");
  const F = await import("../lib/appsFeedCore.ts");
  const A = await import("../lib/appsAccountsCore.ts");

  // ── Who may ──
  const p = o => JSON.stringify({ modules: ["apps"], allProductions: false, ...o });
  ok(canCreateAppAccounts("admin", null) && canCreateAppAccounts("admin", JSON.stringify({ modules: [] })), "admins always");
  ok(canCreateAppAccounts("member", p({ appsCreate: true })), "PSG staff with Apps and the sub-tick");
  ok(!canCreateAppAccounts("member", p({})) && !canCreateAppAccounts("member", p({ appsCreate: false })) && !canCreateAppAccounts("member", p({ appsCreate: "true" })), "…not with Apps alone");
  ok(!canCreateAppAccounts("member", JSON.stringify({ modules: ["finance"], appsCreate: true })), "…not with the sub-tick but no Apps");
  ok(!canCreateAppAccounts("member", null) && !canCreateAppAccounts("member", "not json"), "never by default or with broken permissions");
  ok(!["client", "freelancer", "crew", undefined].some(r => canCreateAppAccounts(r, p({ appsCreate: true }))), "clients, freelancers and crew never, even ticked");

  // ── Where ──
  const xo = F.APPS.find(a => a.key === "x-over"), sd = F.APPS.find(a => a.key === "stage-door");
  ok(F.APPS.map(A.adminTokenEnv).join() === "APPS_ADMIN_TOKEN_XOVER,APPS_ADMIN_TOKEN_STAGE_DOOR,APPS_ADMIN_TOKEN_STAGECYCLE,APPS_ADMIN_TOKEN_NIGHTRUN", "admin token env names, separate from the feed's");
  ok(F.appBase(xo, {}) + A.OPTIONS_PATH === "https://www.x-over.app/api/integrations/psg-hub/accounts/options" && F.appBase(xo, { APPS_FEED_URL_XOVER: "http://localhost:3005/" }) + A.ACCOUNTS_PATH === "http://localhost:3005/api/integrations/psg-hub/accounts", "options and create addresses, with the same local override");
  ok(sd.base === "https://www.stage-door.app" && F.safeAppUrl("https://www.stage-door.app/admin", sd), "Stage Door is asked at www. (the bare domain redirects)");

  // ── The app's options (untrusted) ──
  const rawOpts = (o = {}) => ({
    version: 1, app: "x-over",
    types: [{ key: "demo", label: "Demo", help: "Sample data" }, { key: "trial", label: "Trial", help: "14 days" }, { key: "standard", label: "Standard", help: "Paying" }, { key: "evil", label: "x" }, { key: "demo", label: "dupe" }],
    plans: [{ key: "basic", label: "Basic" }, { key: "pro", label: "Pro", help: "More" }, { key: "bad key!", label: "x" }],
    planRequiredFor: ["standard", "nonsense"],
    discount: true,
    extraFields: [{ key: "venue", label: "Venue name", type: "text", required: true }, { key: "region", label: "Region", type: "select", options: [{ key: "uk", label: "UK" }, { key: "eu", label: "EU" }], required: false }, { key: "x", label: "Empty select", type: "select", options: [] }, { key: "y", label: "Odd", type: "html" }],
    note: "The contact gets the usual welcome email.",
    ...o,
  });
  const opts = A.parseOptions(rawOpts(), xo);
  ok(opts && opts.types.map(t => t.key).join() === "demo,trial,standard", "unknown and repeated types are dropped");
  ok(opts.plans.map(x => x.key).join() === "basic,pro" && opts.planRequiredFor.join() === "standard", "bad plan keys and unknown types in planRequiredFor are dropped");
  ok(opts.extraFields.map(f => f.key).join() === "venue,region" && opts.discount === true && opts.note.startsWith("The contact"), "only text and select extra fields with options come through");
  ok(A.parseOptions(rawOpts({ app: "nightrun" }), xo) === null && A.parseOptions(rawOpts({ version: 2 }), xo) === null && A.parseOptions(rawOpts({ types: [] }), xo) === null && A.parseOptions(null, xo) === null, "options for another app, version, with no types, or not an object are refused");
  ok(A.parseOptions(rawOpts({ discount: "yes", plans: [] }), xo).discount === false && A.parseOptions(rawOpts({ plans: [] }), xo).planRequiredFor.length === 0, "discount only when exactly true; no plans means no plan needed");

  // ── Checking the form ──
  const rid = "3f2b8c1e-7a4d-4e5f-9b6a-1c2d3e4f5a6b";
  const form = (o = {}) => ({ type: "trial", companyName: "  Acme   Theatre ", contactName: "Jo Bloggs", contactEmail: " Jo@Example.COM ", extra: { venue: "The Old Vic", region: "uk", sneaky: "x" }, requestId: rid, requestedBy: "Someone Else", ...o });
  const good = A.checkCreateBody(form(), opts);
  ok(good.ok && good.body.companyName === "Acme Theatre" && good.body.contactEmail === "jo@example.com", "names are tidied and the email lower-cased");
  ok(good.ok && !("requestedBy" in good.body) && !("sneaky" in good.body.extra) && good.body.extra.venue === "The Old Vic", "requestedBy from the browser and unknown extras are dropped");
  const bad = (o, field) => { const r = A.checkCreateBody(form(o), opts); return !r.ok && r.field === field; };
  ok(bad({ type: "evil" }, "type") && bad({ type: undefined }, "type"), "type must be one the app offers");
  ok(bad({ companyName: "A" }, "companyName") && bad({ companyName: "x".repeat(121) }, "companyName") && bad({ contactName: " " }, "contactName"), "names need 2 to 120 characters");
  ok(bad({ contactEmail: "not an email" }, "contactEmail") && bad({ contactEmail: "a@b" }, "contactEmail") && bad({ contactEmail: "<a@b.com>" }, "contactEmail"), "email format checked");
  ok(bad({ type: "standard" }, "plan") && A.checkCreateBody(form({ type: "standard", plan: "pro" }), opts).ok && bad({ plan: "gold" }, "plan"), "plan required for standard, must be in the list");
  ok(A.checkCreateBody(form({ discountPercent: 15 }), opts).body.discountPercent === 15 && A.checkCreateBody(form({ discountPercent: "20" }), opts).body.discountPercent === 20 && A.checkCreateBody(form({ discountPercent: "" }), opts).ok, "a whole-number discount comes through; empty means none");
  ok(bad({ discountPercent: 101 }, "discountPercent") && bad({ discountPercent: 2.5 }, "discountPercent") && bad({ discountPercent: -1 }, "discountPercent"), "discount 0 to 100, whole numbers only");
  const noDisc = A.parseOptions(rawOpts({ discount: false, plans: [] }), xo);
  ok(!A.checkCreateBody(form({ discountPercent: 10 }), noDisc).ok && !A.checkCreateBody(form({ plan: "basic" }), noDisc).ok, "no discount or plan when the app doesn't take them");
  ok(bad({ extra: {} }, "extra.venue") && bad({ extra: { venue: "V", region: "mars" } }, "extra.region") && bad({ extra: { venue: "x".repeat(201) } }, "extra.venue"), "required extras, select options and lengths checked");
  ok(!A.checkCreateBody(form({ requestId: "1" }), opts).ok && !A.checkCreateBody(form({ requestId: undefined }), opts).ok && !A.checkCreateBody("nope", opts).ok, "a missing or junk requestId is refused");
  ok(A.requestedByOf({ id: 4, name: "Toby Davis", email: "toby@example.com" }) === "Toby Davis (toby@example.com) via PSG Hub" && A.requestedByOf({ id: 4, name: "", email: "" }) === "PSG Hub user #4 via PSG Hub", "requestedBy is the Hub user's name and email");

  // ── The app's reply (untrusted) ──
  const okReply = A.parseCreateReply({ ok: true, id: "org_1", name: "Acme Theatre", type: "trial", url: "https://www.x-over.app/admin/orgs/1", invited: true, message: "Acme Theatre is on a 14-day trial." }, xo, 201, opts);
  ok(okReply.ok && okReply.url === "https://www.x-over.app/admin/orgs/1" && okReply.invited === true && okReply.message.includes("trial"), "a good reply comes through");
  const evil = A.parseCreateReply({ ok: true, id: "org_2", url: "https://evil.example/phish", invited: "yes", message: "<b>hi</b>" }, xo, 201, opts);
  ok(evil.ok && evil.url === "" && evil.invited === false && evil.message === "<b>hi</b>", "a link off the app's site is dropped; text stays text");
  const dup = A.parseCreateReply({ ok: false, error: "That email already belongs to Acme Theatre.", field: "contactEmail" }, xo, 409, opts);
  ok(!dup.ok && dup.field === "contactEmail" && dup.error.startsWith("That email"), "the app's error is shown next to the right field");
  ok(A.parseCreateReply({ ok: false, error: "Venue missing", field: "venue" }, xo, 400, opts).field === "extra.venue" && A.parseCreateReply({ ok: false, error: "x", field: "__proto__" }, xo, 400, opts).field === undefined, "extra fields are matched; unknown fields dropped");
  ok(A.parseCreateReply({ error: "unauthorized" }, xo, 401, opts).error.includes("refused") && A.parseCreateReply({ error: "not set up" }, xo, 503, opts).error.includes("isn't set up"), "401 and 503 in plain words");
  ok(!A.parseCreateReply({ ok: false, error: "stack trace at line 3" }, xo, 500, opts).error.includes("stack") && !A.parseCreateReply({ ok: true }, xo, 201, opts).ok, "a 500's own words and a reply with no id aren't trusted");
  return results;
};
