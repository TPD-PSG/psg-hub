import { run } from "./lib.mjs";
import { leadInput, looksLikeBot, leadSourceLine, dealFrom, bySource, leadFromEmail, sourceLabel } from "../lib/marketingLeadCore.ts";
import { leadFigures, leadLine, summarise } from "../lib/marketingReportsCore.ts";

// Marketing stage 2e (6 Dec 2026): leads. They come from the website form, the enquiries inbox or are
// typed in; they wait as "new" until "Add to BD" (a deal at Lead stage, with the source) or "Not a
// lead". The enquiries inbox itself is never read here (it would reach a real mailbox), and every
// alert goes to the test admin, named as the test brands' approver.
export default () => run("marketing-leads", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Ml${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  const g = leadInput({ name: "  Sam   Lee ", email: "SAM@Example.test", company: "Big Theatre", enquiry: "A set for spring", utm_source: "linkedin", campaignId: "7" });
  ok(g.lead?.name === "Sam Lee" && g.lead.email === "sam@example.test" && g.lead.organisation === "Big Theatre" && g.lead.message === "A set for spring" && g.lead.channel === "linkedin" && g.lead.campaignId === 7, "a form's fields are tidied, with common alternative names");
  ok("error" in leadInput({ email: "a@example.test" }) && "error" in leadInput({ name: "Sam" }) && "error" in leadInput({ name: "Sam", email: "not-an-email" }), "it needs a name and a real email or a phone");
  ok("lead" in leadInput({ name: "Sam", phone: "01234 567890" }), "a phone number alone is enough");
  ok(looksLikeBot({ website: "http://spam" }) && looksLikeBot({ startedAt: 1000 }, 1500) && !looksLikeBot({ startedAt: 1000 }, 5000) && !looksLikeBot({}), "bots: the hidden field filled in, or sent in under 2 seconds");
  ok(leadSourceLine({ source: "website", channel: "LinkedIn", campaign: { name: "Spring hires" } }) === "Marketing · Website form · LinkedIn · Spring hires" && leadSourceLine({ source: "manual" }) === "Marketing · Typed in", "the BD deal's source says where the lead came from");
  const deal = dealFrom({ name: "Sam", organisation: "Big Theatre", email: "sam@example.test", message: "A set", page: "https://example.test/contact" });
  ok(deal.title === "Enquiry: Big Theatre (Sam)" && /Contact: Sam · sam@example.test/.test(deal.description) && /Sent from https:\/\/example.test\/contact/.test(deal.description), "the deal's title and notes come from the lead");
  const counts = bySource([{ source: "website", status: "added" }, { source: "website", status: "new" }, { source: "email", status: "dismissed" }]);
  ok(counts[0].total === 2 && counts[0].added === 1 && counts[1].total === 1 && counts[2].total === 0, "leads are counted by source");
  const fromMail = leadFromEmail({ subject: "Quote please", bodyPreview: "We need a truss", from: { emailAddress: { name: "Jo Bloggs", address: "Jo@Example.test" } } });
  ok(fromMail.lead?.name === "Jo Bloggs" && fromMail.lead.email === "jo@example.test" && /Quote please\n\nWe need a truss/.test(fromMail.lead.message) && fromMail.lead.channel === "Email", "an emailed enquiry becomes a lead");
  ok(sourceLabel("email") === "Enquiries inbox", "sources have plain names");
  const lf = leadFigures([{ source: "website", status: "added", day: "2026-12-02" }, { source: "manual", status: "new", day: "2026-12-03" }, { source: "website", status: "new", day: "2026-11-25" }], "2026-11-30", "2026-12-06", { start: "2026-11-23", end: "2026-11-29" });
  ok(lf.now === 2 && lf.before === 1 && lf.added === 1 && leadLine(lf) === "2 leads came in (+100%), 1 added to BD: Website form 1, Typed in 1.", "reports count the period's leads against the one before");
  const rep = summarise({ kind: "weekly", start: "2026-11-30", end: "2026-12-06", brands: [], posted: [], failed: [], waiting: [], metrics: [], leads: [] });
  ok(rep.leads?.now === 0 && !rep.notYet.some(x => /Leads/.test(x)), "leads are in reports now, not listed as still to come");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, approvers: { create: { userId: admin.id } } } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    const c = await login(client.email);
    ok((await m("/api/marketing/leads")).status === 403 && (await c("/api/marketing/leads")).status === 403, "people without Marketing can't see leads");

    let r = await send(a, "/api/marketing/leads", "POST", { name: `${tag} Typed`, email: "typed@example.test", organisation: "Small Rep", brandId: ours.id, channel: "Phone call", message: "Ring back" });
    const typed = await json(r);
    ok(r.status === 201 && typed.source === "manual" && typed.status === "new" && typed.brand?.id === ours.id, "a lead can be typed in");
    ok((await send(a, "/api/marketing/leads", "POST", { name: `${tag} Bad` })).status === 400, "with a way to reply");

    // The public website form
    const form = (body, ip, headers = {}) => anon("/api/marketing/enquiry", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip, ...headers }, body: JSON.stringify(body) });
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 20}`;
    ok((await form({ name: `${tag} Nobody`, email: "x@example.test" }, ip)).status === 400, "the form must say which brand");
    r = await form({ brand: ours.id, name: `${tag} Web`, email: "web@example.test", company: "Big Theatre", message: "A set for spring", utm_source: "LinkedIn", page: "https://example.test/contact" }, ip);
    ok(r.status === 201, "the website form sends a lead without signing in");
    const web = await db.marketingLead.findFirst({ where: { name: `${tag} Web` } });
    ok(web?.source === "website" && web.brandId === ours.id && web.channel === "LinkedIn", "it's saved as from the website, for that brand");
    const alert = await db.notification.findFirst({ where: { userId: admin.id, kind: "marketing_lead", title: { contains: `${tag} Web` } } });
    ok(!!alert && alert.link === "/marketing?tab=campaigns", "the brand's approver is told");
    r = await form({ brand: ours.id, name: `${tag} Bot`, email: "bot@example.test", website: "http://spam.example.test" }, ip);
    ok(r.status === 200 && !(await db.marketingLead.findFirst({ where: { name: `${tag} Bot` } })), "a bot gets a polite reply and no lead");
    for (let i = 0; i < 4; i++) await form({ brand: ours.id, name: `${tag} Flood ${i}`, email: "flood@example.test" }, ip);
    r = await form({ brand: ours.id, name: `${tag} Flood 5`, email: "flood@example.test" }, ip);
    ok(r.status === 429, "each address can send 5 an hour");

    // The list
    const list = await json(await a("/api/marketing/leads"));
    ok(list.leads.some(l => l.id === typed.id) && list.leads.some(l => l.id === web.id) && list.canBd === true, "new leads are listed, and admins can add them to BD");
    ok(list.bySource.find(s => s.source === "website").total >= 1 && list.last30 >= 2, "with the last 30 days by source");

    // Add to BD
    r = await send(a, `/api/marketing/leads/${web.id}`, "PATCH", { action: "bd" });
    const added = await json(r);
    ok(r.status === 200 && added.status === "added" && added.opportunityId, "Add to BD");
    const opp = await db.opportunity.findUnique({ where: { id: added.opportunityId }, include: { activities: true } });
    ok(opp?.stage === "lead" && opp.leadSource === "Marketing · Website form · LinkedIn" && opp.title === `Enquiry: Big Theatre (${tag} Web)` && opp.ownerUserId === admin.id && opp.activities.length === 1, "makes a deal at Lead stage, with its source, owned by whoever pressed it");
    ok((await send(a, `/api/marketing/leads/${web.id}`, "PATCH", { action: "bd" })).status === 409, "only once");
    ok((await send(a, `/api/marketing/leads/${web.id}`, "PATCH", { action: "dismiss" })).status === 409, "and once in BD it's changed there");

    // Not a lead, and back
    r = await send(a, `/api/marketing/leads/${typed.id}`, "PATCH", { action: "dismiss" });
    ok(r.status === 200 && (await json(r)).status === "dismissed", "Not a lead");
    ok(!(await json(await a("/api/marketing/leads"))).leads.some(l => l.id === typed.id) && (await json(await a("/api/marketing/leads?status=dismissed"))).leads.some(l => l.id === typed.id), "it leaves the new list");
    r = await send(a, `/api/marketing/leads/${typed.id}`, "PATCH", { action: "reopen" });
    ok(r.status === 200 && (await json(r)).status === "new", "and can be reopened");
    ok((await send(a, `/api/marketing/leads/${typed.id}`, "PATCH", { action: "launch" })).status === 400 && (await send(a, "/api/marketing/leads/99999999", "PATCH", { action: "dismiss" })).status === 404, "anything else is refused");

    // The inbox reader is the live server's, not the public's
    ok((await anon("/api/marketing/enquiries/import", { method: "POST" })).status === 401 || (await anon("/api/marketing/enquiries/import", { method: "POST" })).status === 403, "nobody outside can make it read the enquiries inbox");

    const ov = await json(await a("/api/marketing/overview"));
    ok(Array.isArray(ov.tiles?.leads) && ov.tiles.leads[0] >= 2, "the Overview counts leads in the last 30 days");
  } finally {
    const leads = await db.marketingLead.findMany({ where: { name: { startsWith: tag } }, select: { opportunityId: true } });
    const opps = leads.map(l => l.opportunityId).filter(Boolean);
    if (opps.length) await db.opportunity.deleteMany({ where: { id: { in: opps } } });
    await db.marketingLead.deleteMany({ where: { name: { startsWith: tag } } });
    await db.notification.deleteMany({ where: { kind: "marketing_lead", title: { contains: tag } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
  }
});
