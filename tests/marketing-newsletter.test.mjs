import { run } from "./lib.mjs";
import { listCsv, listFilter, listSummary, matches, stateOf } from "../lib/mailingListCore.ts";
import { draftParts, draftDue, draftWords, issueBody, issueInput, monthLabel, partsFor, previousMonth, appsReason } from "../lib/appsNewsletterCore.ts";
import { contactInput, canReceive, bodyHtml, newsletterEmail, reasonLine, cleanEmail, brandIdsOf, newsletterInput, consentLabel, chosenBrandIds, preferenceSections, preferencesPage, appContactInput, appContactPlan, appTokenEnv, isPersonalEmail, ICO_NUMBER, PRIVACY_EMAIL } from "../lib/marketingEmailCore.ts";

// Marketing stage 3a (6 Dec 2026): newsletters and consent. Only example.test addresses; no email
// leaves (Microsoft mail isn't set up where tests run, so the sign-up's confirm email fails quietly),
// and the sending job (runNewsletters) isn't run here. Approving is checked; sending is the live
// server's.
export default () => run("marketing-newsletter", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Mn${Date.now().toString(36)}`;
  const t = tag.toLowerCase();
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  ok(cleanEmail(" Sam@Example.TEST ") === "sam@example.test" && cleanEmail("nope") === null && cleanEmail("") === null, "email addresses are tidied and checked");
  ok(brandIdsOf("[1,2,\"3\",-1]").join() === "1,2,3" && brandIdsOf("rubbish").length === 0, "brand lists are read safely");
  ok("error" in contactInput({ email: "a@example.test", brandIds: [1] }), "someone added in the Hub needs a note of how they agreed");
  ok("error" in contactInput({ email: "a@example.test", consentNote: "Said yes at the show", brandIds: [] }), "and a brand");
  const ci = contactInput({ email: "A@Example.test", consentNote: " Said yes at the show ", brandIds: [2, "2", 3], name: " Sam " });
  ok(ci.contact?.email === "a@example.test" && ci.contact.brandIds.join() === "2,3" && ci.contact.name === "Sam", "a good one is tidied");
  const base = { consentSource: "hub", confirmedAt: new Date(), unsubscribedAt: null, brandIds: "[4]" };
  ok(canReceive(base, 4) && !canReceive(base, 5), "only on the brands they're on");
  ok(!canReceive({ ...base, unsubscribedAt: new Date() }, 4), "never after unsubscribing");
  ok(!canReceive({ ...base, consentSource: "website", confirmedAt: null }, 4), "a website sign-up gets nothing until they confirm");
  ok(!canReceive({ ...base, consentSource: "bought_list" }, 4), "and there's no other way on");
  const html = bodyHtml("## News\n\nHello **all**\nline two\n\n- one\n- two\n\nSee [our site](https://example.test/x) <script>alert(1)</script>\n\n[bad](javascript:alert(1))");
  ok(/<h2[^>]*>News<\/h2>/.test(html) && /<b>all<\/b><br>line two/.test(html) && /<ul[^>]*><li>one<\/li><li>two<\/li><\/ul>/.test(html) && /<a href="https:\/\/example.test\/x"/.test(html), "the simple marks become headings, bold, lists and links");
  ok(!/<script/.test(html) && /&lt;script&gt;/.test(html) && !/href="javascript/.test(html), "anything else is shown as typed, and only https links work");
  const mail = newsletterEmail({ brand: "Ours <b>", color: "#ff0000", subject: "Hi", body: "Text here", unsubscribeUrl: "https://hub.example.test/u?t=abc", reason: reasonLine("soft_opt_in", "Ours") });
  ok(mail.includes("https://hub.example.test/u?t=abc") && mail.includes("Unsubscribe") && mail.includes(PRIVACY_EMAIL) && mail.includes(ICO_NUMBER) && mail.includes("Ours &lt;b&gt;"), "every email has the unsubscribe link, the privacy contact and the ICO number");
  ok(/worked with Ours/.test(reasonLine("soft_opt_in", "Ours")) && /signed up/.test(reasonLine("website", "Ours")), "and says why they get it");
  ok("error" in newsletterInput({ subject: "", body: "x".repeat(30) }) && "error" in newsletterInput({ subject: "Hi", body: "short" }) && newsletterInput({ subject: " Hi  there ", body: "x".repeat(30) }).subject === "Hi there", "a newsletter needs a subject and some text");
  ok(/soft opt-in/.test(consentLabel("soft_opt_in")), "consent sources have plain names");

  // PSG mailing list stage 1 (19 Dec 2026): one list, PSG news and Apps sections, people choose
  const withPrefs = newsletterEmail({ brand: "Ours", color: null, subject: "Hi", body: "Text here", unsubscribeUrl: "https://hub.example.test/u?t=abc", preferencesUrl: "https://hub.example.test/p?t=abc", reason: "Why" });
  ok(withPrefs.includes("https://hub.example.test/p?t=abc") && /Choose which emails you get/.test(withPrefs) && withPrefs.includes("https://hub.example.test/u?t=abc"), "emails link to the choices page as well as unsubscribe");
  ok(canReceive({ consentSource: "preferences", confirmedAt: new Date(), unsubscribedAt: null, brandIds: "[4]" }, 4), "choosing on the preferences page counts as agreeing");
  const secs = preferenceSections([{ id: 1, name: "PSG", isApp: false }, { id: 2, name: "Stage Door", isApp: true }, { id: 3, name: "TWS", isApp: false }]);
  ok(secs.psg.map(b => b.id).join() === "1,3" && secs.apps.map(b => b.id).join() === "2", "brands split into PSG news and Apps");
  ok(chosenBrandIds(["2", "9", 3], [1, 2, 3], [1, 7]).join() === "2,3,7", "only ticks the page showed count; brands it didn't show stay as they were");
  const pg = preferencesPage({ email: "a@example.test", token: "tok<", ticked: [2], sections: secs, unsubscribed: false });
  // Stage 2 (19 Dec 2026): contacts sent in by the apps
  ok(appTokenEnv("stage-door") === "MAILING_LIST_TOKEN_STAGE_DOOR" && appTokenEnv("x-over") === "MAILING_LIST_TOKEN_X_OVER", "each app has its own secret's name");
  ok("error" in appContactInput({ email: "nope", source: "demo" }) && "error" in appContactInput({ email: "a@example.test", source: "bought" }), "an app's contact needs a real address and a known source");
  const ac = appContactInput({ email: " A@Example.test ", source: "trial", name: " Sam ", optOut: "yes" });
  ok(ac.email === "a@example.test" && ac.name === "Sam" && ac.optOut === false && appContactInput({ email: "a@example.test", source: "demo", optOut: true }).optOut === true, "tidied, and only a real true means they said no");
  const plan = (c, had, erased = false) => appContactPlan({ email: "a@example.test", name: null, organisation: null, source: "demo", optOut: false, existing: false, ...c }, had, erased, 4).result;
  const on = { unsubscribedAt: null, confirmedAt: new Date(), brandIds: "[4]" };
  ok(plan({ optOut: true }, null) === "opted_out", "someone who ticked \"Don't send me PSG app news\" isn't saved");
  ok(plan({}, null, true) === "erased" && plan({}, { ...on, unsubscribedAt: new Date() }) === "unsubscribed", "nobody erased or unsubscribed is put back");
  ok(plan({}, null) === "create" && plan({}, on) === "already" && plan({}, { ...on, brandIds: "[1]" }) === "add", "new people join with the app ticked; others get the app added");
  ok(plan({ source: "newsletter" }, null) === "confirm" && plan({ source: "newsletter" }, on) === "already", "a newsletter-only sign-up confirms by email first");
  ok(isPersonalEmail("Sam@GMAIL.com") && isPersonalEmail("x@btinternet.com") && !isPersonalEmail("sam@leedsgrand.co.uk"), "free email services count as personal, company domains don't");
  ok(plan({ existing: true, email: "sam@gmail.com" }, null) === "personal" && plan({ existing: true, email: "sam@venue.co.uk" }, null) === "create" && plan({ email: "sam@gmail.com" }, null) === "create", "people already in an app join only with a work address; personal ones are asked in the app; new sign-ups saw the box");
  ok(appContactInput({ email: "a@example.test", source: "asked", existing: true }).existing === false && appContactInput({ email: "a@example.test", source: "customer", existing: true }).existing === true, "a yes given in the app is never treated as an existing contact");

  // Mailing list stage 6: the monthly Apps newsletter (Toby, 19 Dec: sends when approved; quiet apps get "Coming soon")
  const apps = [
    { brandId: 1, name: "Stage Door", releases: [{ version: "1.4", notes: "- Fire roll call on tablets\nFaster sign-in\n" }, { version: "1.5", notes: "Faster sign-in\nVisitor badges" }], roadmap: [{ column: "now", title: "Ignored when there are releases" }] },
    { brandId: 2, name: "Stagecycle", releases: [], roadmap: [{ column: "next", title: "Venue reports" }, { column: "now", title: "Carbon totals" }, { column: "later", title: "Not this" }] },
    { brandId: 3, name: "x-over", releases: [], roadmap: [] },
  ];
  const parts = draftParts(apps);
  ok(parts.length === 2 && parts[0].from === "releases" && parts[0].body === "New this month:\n\n- Fire roll call on tablets\n- Faster sign-in\n- Visitor badges", "an app's releases that month become its part, tidied and without repeats");
  ok(parts[1].from === "roadmap" && parts[1].body === "Coming soon:\n\n- Carbon totals\n- Venue reports", "an app with no releases gets Coming soon from Now then Next; Later isn't used");
  ok(!parts.some(p => p.brandId === 3), "an app with nothing to say has no part");
  ok(partsFor(parts, [2, 9]).map(p => p.brandId).join() === "2" && issueBody("Hello", partsFor(parts, [2])) === "Hello\n\n## Stagecycle\n\nComing soon:\n\n- Carbon totals\n- Venue reports", "each person gets the intro and only their apps' parts");
  ok(appsReason(parts) === "You get this because you use or asked about Stage Door and Stagecycle.", "the footer names their apps");
  ok(monthLabel("2026-12") === "December 2026" && previousMonth("2027-01") === "2026-12" && draftWords("2026-12").subject.includes("December 2026"), "months");
  ok(draftDue(1, false) && draftDue(7, false) && !draftDue(8, false) && !draftDue(1, true), "drafted on the 1st (up to the 7th if the server was down), once");
  const ed = issueInput({ subject: " Hi ", intro: "Hello", parts: [{ brandId: 1, title: "Stage Door", body: "x", from: "releases" }, { brandId: 1, title: "Again", body: "y" }, { brandId: 2, title: "Stagecycle", body: "  " }, { brandId: 99, title: "Not an app", body: "z" }] }, [1, 2]);
  ok(!("error" in ed) && ed.parts.length === 1 && ed.subject === "Hi", "an edit keeps app brands only, once each, and drops emptied parts");
  ok("error" in issueInput({ subject: "Hi", intro: "Hello", parts: [] }, [1]), "an issue needs at least one part");

  // Marketing › Mailing list (19 Dec): the whole list in one place, Apps as a whole, and a download
  const lb = [{ id: 1, name: "PSG", isApp: false }, { id: 2, name: "Stage Door", isApp: true }, { id: 3, name: "Stagecycle", isApp: true }];
  const now = Date.now(), old = new Date(now - 90 * 86400e3);
  const lc = [
    { id: 1, email: "a@venue.test", name: "Ann", organisation: "The Grand", brandIds: "[1,2]", consentSource: "app", consentNote: "Stage Door: demo request", consentAt: new Date(now), confirmedAt: new Date(now), unsubscribedAt: null, createdAt: new Date(now) },
    { id: 2, email: "b@venue.test", name: "=HYPERLINK(1)", organisation: null, brandIds: "[1]", consentSource: "soft_opt_in", consentNote: null, consentAt: old, confirmedAt: old, unsubscribedAt: null, createdAt: old },
    { id: 3, email: "c@venue.test", name: null, organisation: null, brandIds: "[3]", consentSource: "website", consentNote: null, consentAt: old, confirmedAt: null, unsubscribedAt: null, createdAt: old },
    { id: 4, email: "d@venue.test", name: null, organisation: null, brandIds: "[3]", consentSource: "app", consentNote: null, consentAt: old, confirmedAt: old, unsubscribedAt: old, createdAt: old },
  ];
  const sum = listSummary(lc, lb, now);
  ok(sum.getting === 2 && sum.waiting === 1 && sum.unsubscribed === 1 && sum.psg === 2 && sum.apps === 1 && sum.newThisMonth === 1, "the numbers: getting emails, waiting, unsubscribed, PSG news and Apps as a whole, new in 30 days");
  ok(sum.brands.find(b => b.id === 2).count === 1 && sum.brands.find(b => b.id === 3).count === 0 && sum.sources[0].count === 1, "each brand counts only people a newsletter would reach");
  const lf = o => listFilter(new URLSearchParams(o));
  ok(lc.filter(c => matches(c, lf({ section: "apps", status: "all" }), lb)).map(c => c.id).join() === "1,3,4" && lc.filter(c => matches(c, lf({ section: "psg" }), lb)).map(c => c.id).join() === "1,2", "Apps and PSG news filter on what people have ticked");
  ok(lc.filter(c => matches(c, lf({ q: "grand" }), lb)).length === 1 && lf({ section: "<x>", status: "nope" }).section === "all" && stateOf(lc[2]) === "waiting", "search, and a bad filter falls back");
  const csv = listCsv(lc.slice(0, 2), lb);
  ok(csv.includes('"PSG","Stage Door","From an app"') === false && csv.includes('"Ann","The Grand","Getting emails","PSG","Stage Door"') && csv.includes(`"'=HYPERLINK(1)"`), "the download lists ticks under PSG news and Apps, and a formula can't run in Excel");
  ok(canReceive({ consentSource: "app", confirmedAt: new Date(), unsubscribedAt: null, brandIds: "[4]" }, 4) && /use or asked about Stage Door/.test(reasonLine("app", "Stage Door")), "app contacts may be sent the app's news, and are told why");
  ok(/PSG news/.test(pg) && /Apps news/.test(pg) && /value="2" checked/.test(pg) && !/value="1" checked/.test(pg) && /Unsubscribe from everything/.test(pg) && !/<script/.test(pg) && pg.includes("tok&lt;"), "the page shows both sections with their ticks and an unsubscribe-all button, and no scripts");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, color: "#123456", approvers: { create: { userId: admin.id } } } });
  const cl = await db.client.create({ data: { name: `${tag} Client`, type: "venue", contacts: { create: [{ name: "Kim", email: `kim.${t}@example.test` }, { name: "Lou", email: `lou.${t}@example.test` }, { name: "No email" }] } } });
  const erased = [];
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    const c = await login(client.email);
    ok((await m("/api/marketing/contacts")).status === 403 && (await c("/api/marketing/newsletters")).status === 403, "people without Marketing can't see the lists");

    // Added in the Hub
    let r = await send(a, "/api/marketing/contacts", "POST", { email: `added.${t}@example.test`, name: "Ali", brandIds: [ours.id] });
    ok(r.status === 400, "adding someone needs how they agreed");
    r = await send(a, "/api/marketing/contacts", "POST", { email: `added.${t}@example.test`, name: "Ali", brandIds: [ours.id], consentNote: "Ticked the box at the ABTT show" });
    const added = await json(r);
    ok(r.status === 201 && added.consentSource === "hub" && added.confirmedAt && added.brandIds.includes(ours.id), "someone added with their agreement is on the list at once");
    const ml = await json(await a(`/api/marketing/mailing-list?section=${ours.id}&q=${t}`));
    ok(ml.contacts.some(x => x.id === added.id) && ml.summary.getting >= 1 && ml.brands.some(b => b.id === ours.id), "Marketing › Mailing list shows them under their brand");
    const dl = await a(`/api/marketing/mailing-list?section=${ours.id}&q=${t}&format=csv`);
    ok(dl.status === 200 && /text\/csv/.test(dl.headers.get("content-type") ?? "") && (await dl.text()).includes(`added.${t}@example.test`), "and the spreadsheet download has them");
    ok((await m("/api/marketing/mailing-list")).status === 403, "people without Marketing can't see the mailing list");

    // From clients (soft opt-in)
    ok((await send(a, "/api/marketing/contacts/import", "POST", { brandId: ours.id, clientIds: [] })).status === 400, "import needs the clients");
    r = await send(a, "/api/marketing/contacts/import", "POST", { brandId: ours.id, clientIds: [cl.id] });
    const imp = await json(r);
    ok(r.status === 200 && imp.added === 2, "a client's contacts with emails are added");
    const kim = await db.marketingContact.findUnique({ where: { email: `kim.${t}@example.test` } });
    ok(kim?.consentSource === "soft_opt_in" && /Existing client/.test(kim.consentNote ?? "") && kim.confirmedAt, "as soft opt-in, saying which client");
    ok((await json(await send(a, "/api/marketing/contacts/import", "POST", { brandId: ours.id, clientIds: [cl.id] }))).already === 2, "again, nobody is added twice");

    let list = await json(await a(`/api/marketing/contacts?brandId=${ours.id}`));
    ok(list.contacts.length === 3 && list.counts[ours.id] === 3 && list.clients.some(x => x.id === cl.id && x.withEmail === 2), "the list shows them, with the brand's count and clients to add from");
    ok((await json(await a(`/api/marketing/contacts?brandId=${ours.id}&q=kim.${t}`))).contacts.length === 1, "and can be searched");

    // Unsubscribed by request: never added back by an import, nor by hand
    r = await send(a, `/api/marketing/contacts/${kim.id}`, "PATCH", { action: "unsubscribe" });
    ok(r.status === 200 && (await db.marketingContact.findUnique({ where: { id: kim.id } })).unsubscribedAt, "someone can be unsubscribed when they ask");
    ok((await json(await send(a, "/api/marketing/contacts/import", "POST", { brandId: ours.id, clientIds: [cl.id] }))).unsubscribed === 1, "an import leaves them off");
    ok((await send(a, "/api/marketing/contacts", "POST", { email: `kim.${t}@example.test`, brandIds: [ours.id], consentNote: "Said yes on the phone" })).status === 409, "and they can't be added back by hand");
    list = await json(await a(`/api/marketing/contacts?brandId=${ours.id}&status=unsubscribed`));
    ok(list.contacts.some(x => x.id === kim.id) && list.counts[ours.id] === 2, "they show as unsubscribed and leave the count");

    // The unsubscribe link: a page with a button (so link checkers can't unsubscribe anyone), then the button
    const lou = await db.marketingContact.findUnique({ where: { email: `lou.${t}@example.test` } });
    r = await anon(`/api/marketing/newsletter/unsubscribe?t=${encodeURIComponent(lou.token)}`);
    ok(r.status === 200 && /<button/.test(await r.text()) && !(await db.marketingContact.findUnique({ where: { id: lou.id } })).unsubscribedAt, "opening the unsubscribe link shows a button and changes nothing");
    r = await anon("/api/marketing/newsletter/unsubscribe", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `t=${encodeURIComponent(lou.token)}` });
    ok(r.status === 200 && (await db.marketingContact.findUnique({ where: { id: lou.id } })).unsubscribedAt, "pressing it unsubscribes them, without signing in");
    ok((await anon("/api/marketing/newsletter/unsubscribe?t=test")).status === 200, "a test email's link does nothing");

    // Erase (right to be forgotten): admins only; a fingerprint stops an import adding them back
    erased.push(lou.id);
    ok((await send(a, `/api/marketing/contacts/${lou.id}`, "DELETE")).status === 200, "an admin can erase someone");
    const gone = await db.marketingContact.findUnique({ where: { id: lou.id } });
    ok(gone.email.startsWith("erased:") && !gone.email.includes("lou") && gone.name === null && gone.organisation === null, "their details go");
    ok(!(await json(await a("/api/marketing/contacts?status=all"))).contacts.some(x => x.id === lou.id), "and they're not listed");
    ok((await json(await send(a, "/api/marketing/contacts/import", "POST", { brandId: ours.id, clientIds: [cl.id] }))).unsubscribed === 2 && !(await db.marketingContact.findUnique({ where: { email: `lou.${t}@example.test` } })), "an import can't put them back");

    // Website sign-up: double opt-in
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 20}`;
    const signup = (body, headers = {}) => anon("/api/marketing/newsletter/signup", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip, ...headers }, body: JSON.stringify(body) });
    ok((await signup({ email: `web.${t}@example.test` })).status === 400, "the sign-up must say which brand");
    ok((await signup({ brand: ours.id, email: "not-an-email" })).status === 400, "and have a real address");
    r = await signup({ brand: ours.id, email: `web.${t}@example.test`, name: "Web Person" });
    ok(r.status === 201 && /check your email/i.test((await json(r)).message ?? ""), "signing up asks them to confirm by email");
    const web = await db.marketingContact.findUnique({ where: { email: `web.${t}@example.test` } });
    ok(web?.consentSource === "website" && !web.confirmedAt && !canReceive(web, ours.id), "until they confirm, they get nothing");
    ok((await json(await a("/api/marketing/contacts?status=waiting"))).contacts.some(x => x.id === web.id), "they wait in the Hub as not confirmed");
    r = await signup({ brand: ours.id, email: `bot.${t}@example.test`, website: "http://spam.example.test" });
    ok(r.status === 200 && !(await db.marketingContact.findUnique({ where: { email: `bot.${t}@example.test` } })), "a bot gets a polite reply and isn't saved");
    r = await anon("/api/marketing/newsletter/signup", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "x-forwarded-for": `198.51.101.${Math.floor(Math.random() * 200) + 20}` }, body: `brand=${ours.id}&email=form.${t}%40example.test` });
    ok(r.status === 201 && /text\/html/.test(r.headers.get("content-type") ?? "") && /Nearly there/.test(await r.text()), "a plain website form gets a page back, not code");
    r = await anon(`/api/marketing/newsletter/confirm?t=${encodeURIComponent(web.token)}`);
    const confirmed = await db.marketingContact.findUnique({ where: { id: web.id } });
    ok(r.status === 200 && confirmed.confirmedAt && canReceive(confirmed, ours.id), "the confirm link puts them on the list");
    ok((await anon("/api/marketing/newsletter/confirm?t=nonsense")).status === 404, "a made-up link does nothing");

    // The preferences page (mailing list stage 1): an app brand in the Apps section
    const app = await db.marketingBrand.create({ data: { name: `${tag} App`, isApp: true } });
    const prefs = body => anon("/api/marketing/newsletter/preferences", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    const tok = encodeURIComponent(web.token);
    r = await anon(`/api/marketing/newsletter/preferences?t=${tok}`);
    let page = await r.text();
    ok(r.status === 200 && new RegExp(`value="${ours.id}" checked`).test(page) && page.includes(`value="${app.id}"`) && !new RegExp(`value="${app.id}" checked`).test(page) && /Apps news/.test(page), "opening the choices link shows their ticks, with the app under Apps");
    ok(!(await db.marketingContact.findUnique({ where: { id: web.id } })).prefsAt, "and changes nothing");
    r = await prefs(`t=${tok}&b=${ours.id}&b=${app.id}`);
    let me = await db.marketingContact.findUnique({ where: { id: web.id } });
    ok(r.status === 200 && /Saved/.test(await r.text()) && canReceive(me, ours.id) && canReceive(me, app.id) && me.prefsAt && me.consentSource === "website", "ticking an app adds it, without signing in, and keeps how they first agreed");
    r = await prefs(`t=${tok}&b=${app.id}`);
    me = await db.marketingContact.findUnique({ where: { id: web.id } });
    ok(!canReceive(me, ours.id) && canReceive(me, app.id), "unticking takes them off that brand only");
    r = await prefs(`t=${tok}&all=off`);
    me = await db.marketingContact.findUnique({ where: { id: web.id } });
    ok(r.status === 200 && me.unsubscribedAt && !canReceive(me, app.id), "Unsubscribe from everything works at once");
    r = await prefs(`t=${tok}&b=${app.id}`);
    me = await db.marketingContact.findUnique({ where: { id: web.id } });
    ok(!me.unsubscribedAt && canReceive(me, app.id) && me.consentSource === "preferences", "ticking again after unsubscribing is their own fresh agreement, and is recorded as such");
    r = await prefs(`t=${tok}`);
    ok((await db.marketingContact.findUnique({ where: { id: web.id } })).unsubscribedAt, "saving with nothing ticked unsubscribes them");
    await prefs(`t=${tok}&b=${ours.id}`); // back on Ours for the newsletter checks below
    ok((await anon(`/api/marketing/newsletter/preferences?t=${encodeURIComponent(lou.token)}`)).status === 404 && (await prefs(`t=${encodeURIComponent(lou.token)}&b=${ours.id}`)).status === 404, "an erased person's link does nothing");
    ok((await anon("/api/marketing/newsletter/preferences?t=test")).status === 200 && (await anon("/api/marketing/newsletter/preferences?t=nonsense")).status === 404, "a test email's link changes nothing; a made-up one doesn't work");
    const ali = await db.marketingContact.findUnique({ where: { email: `added.${t}@example.test` } });
    ok(/choose which emails you get/.test(await (await anon(`/api/marketing/newsletter/unsubscribe?t=${encodeURIComponent(ali.token)}`)).text()), "the unsubscribe page offers the choices instead");

    // The apps' contacts feed: only with the app's own secret (none is set where tests run)
    const fromApp = (body, headers = {}) => anon("/api/marketing/newsletter/from-app", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
    ok((await fromApp({ app: "stage-door", email: `feed.${t}@example.test`, source: "demo" })).status === 401, "an app with no secret can't send contacts in");
    ok((await fromApp({ app: "stage-door", email: `feed.${t}@example.test`, source: "demo" }, { authorization: "Bearer not-the-secret-not-the-secret-not-the-secret" })).status === 401 && !(await db.marketingContact.findUnique({ where: { email: `feed.${t}@example.test` } })), "nor with a wrong one, and nothing is saved");

    // An app brand is set on the brand form (admins)
    ok((await send(a, `/api/marketing/brands/${app.id}`, "PUT", { isApp: true, appKey: "Not A Key!" })).status === 400, "an app key must be lower-case letters, numbers and dashes");
    r = await send(a, `/api/marketing/brands/${app.id}`, "PUT", { isApp: true, appKey: `${t}-app` });
    ok(r.status === 200 && (await db.marketingBrand.findUnique({ where: { id: app.id } })).appKey === `${t}-app`, "a good one is saved");
    ok((await send(a, `/api/marketing/brands/${ours.id}`, "PUT", { appKey: `${t}-app` })).status === 400, "and no two brands share one");

    // Newsletters
    ok((await send(a, "/api/marketing/newsletters", "POST", { brandId: ours.id, subject: "", body: "x".repeat(40) })).status === 400, "a newsletter needs a subject");
    r = await send(a, "/api/marketing/newsletters", "POST", { brandId: ours.id, subject: `${tag} Spring news`, body: "## What's new\n\nWe've built a **new** truss rig. See [it here](https://example.test/rig)." });
    const nl = await json(r);
    ok(r.status === 201 && nl.status === "draft", "a newsletter starts as a draft");
    const box = await json(await a("/api/marketing/newsletters"));
    ok(box.brands.find(b => b.id === ours.id)?.listSize === 2 && box.newsletters.some(n => n.id === nl.id), "the page shows it, and how many it would go to");
    const pv = await json(await a(`/api/marketing/newsletters/${nl.id}`));
    ok(/<h2[^>]*>What&#39;s new|<h2[^>]*>What's new/.test(pv.html) && /Unsubscribe/.test(pv.html), "the preview is the email as it will look");
    ok((await send(a, `/api/marketing/newsletters/${nl.id}`, "PATCH", { action: "launch" })).status === 400, "anything but approve, cancel or test is refused");
    ok((await send(a, `/api/marketing/newsletters/${nl.id}`, "PATCH", { action: "cancel" })).status === 409, "a draft can't be cancelled");
    r = await send(a, `/api/marketing/newsletters/${nl.id}`, "PATCH", { action: "approve" });
    const ap = await json(r);
    ok(r.status === 200 && ap.status === "approved" && ap.approvedAt, "the brand's approver approves it");
    ok(!!(await db.marketingAudit.findFirst({ where: { action: "approved", channel: "email", title: `${tag} Spring news` } })), "and it's in the audit trail");
    ok((await send(a, `/api/marketing/newsletters/${nl.id}`, "PATCH", { action: "approve" })).status === 409 && (await send(a, `/api/marketing/newsletters/${nl.id}`, "DELETE")).status === 409, "approved, it can't be approved again or deleted");
    r = await send(a, `/api/marketing/newsletters/${nl.id}`, "PUT", { subject: `${tag} Spring news!`, body: "Changed after approval, so it goes back." });
    ok(r.status === 200 && (await json(r)).status === "draft", "changed after approval, it goes back to draft");
    await send(a, `/api/marketing/newsletters/${nl.id}`, "PATCH", { action: "approve" });
    r = await send(a, `/api/marketing/newsletters/${nl.id}`, "PATCH", { action: "cancel" });
    ok(r.status === 200 && (await json(r)).status === "cancelled", "the approver can stop it");
    ok((await send(a, `/api/marketing/newsletters/${nl.id}`, "PUT", { subject: "x", body: "x".repeat(30) })).status === 409, "a stopped one can't be changed");

    // Only the approver approves; a brand with nobody on the list can't send
    const other = await db.marketingBrand.create({ data: { name: `${tag} Other`, approvers: { create: { userId: client.id } } } });
    const nl2 = await json(await send(a, "/api/marketing/newsletters", "POST", { brandId: other.id, subject: `${tag} Other news`, body: "Some news that nobody gets yet." }));
    r = await send(a, `/api/marketing/newsletters/${nl2.id}`, "PATCH", { action: "approve" });
    ok(r.status === 403, "only the brand's named approver can approve");
    await db.marketingBrandApprover.deleteMany({ where: { brandId: other.id } });
    ok((await send(a, `/api/marketing/newsletters/${nl2.id}`, "PATCH", { action: "approve" })).status === 409, "nobody on the list: nothing to send");
    ok((await send(a, `/api/marketing/newsletters/${nl2.id}`, "DELETE")).status === 200 && !(await db.marketingNewsletter.findUnique({ where: { id: nl2.id } })), "a draft can be deleted");
    ok((await send(a, "/api/marketing/newsletters/99999999", "PATCH", { action: "approve" })).status === 404, "an unknown newsletter is not found");
  } finally {
    const brands = await db.marketingBrand.findMany({ where: { name: { startsWith: tag } }, select: { id: true } });
    const ids = brands.map(b => b.id);
    await db.marketingNewsletter.deleteMany({ where: { brandId: { in: ids } } });
    await db.marketingAudit.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingContact.deleteMany({ where: { OR: [{ email: { endsWith: `.${t}@example.test` } }, { id: { in: erased } }] } });
    await db.client.deleteMany({ where: { name: { startsWith: tag } } });
    await db.marketingBrand.deleteMany({ where: { id: { in: ids } } });
  }
});
