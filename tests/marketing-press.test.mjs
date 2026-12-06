import { run } from "./lib.mjs";
import { mediaInput, releaseInput, releaseRecipients, releaseEmail, releaseText, releasePrompt, cleanRelease, RELEASE_SYSTEM } from "../lib/marketingPressCore.ts";

// Marketing stage 3d-2 (6 Dec 2026): press releases and the media list. Every address here is
// example.test, and no email can go: Microsoft 365 isn't set up for tests, so sending fails safely
// (which is checked). Claude isn't called: "Draft with the bot" is only checked for its refusals.
export default () => run("marketing-press", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Mp${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const later = new Date(Date.now() + 3 * 86400e3);
  const words = "Production Solutions Group has finished the set for a new touring show, opening at the Lyceum next month.";

  // ── The rules ───────────────────────────────────────────────────────────
  ok("error" in mediaInput({ name: "Jo", email: "jo@example.test", brandIds: [1] }), "a journalist needs a note of why they'd want our releases");
  ok("error" in mediaInput({ name: "Jo", email: "not an email", brandIds: [1], why: "Covers theatre" }) && "error" in mediaInput({ name: "Jo", email: "jo@example.test", brandIds: [], why: "Covers theatre" }), "and a real email and at least one brand");
  const mi = mediaInput({ name: " Jo  Bloggs ", email: " Jo@Example.TEST ", brandIds: [1, "1", 2], why: "Covers technical theatre", outlet: "The Stage" });
  ok(mi.name === "Jo Bloggs" && mi.email === "jo@example.test" && mi.brandIds.join() === "1,2", "names are tidied, emails lower-cased, brands de-duplicated");
  ok("error" in releaseInput({ headline: "Hi", body: "short" }) && "error" in releaseInput({ body: words }), "a release needs a headline and words");
  ok("error" in releaseInput({ headline: "Hi", body: words, embargoUntil: "2001-01-01T10:00:00Z" }), "an embargo can't already be over");
  const ri = releaseInput({ headline: "New show", body: words, embargoUntil: later.toISOString(), mediaIds: [3, "3", -1] });
  ok(ri.embargoUntil?.getTime() === later.getTime() && ri.mediaIds.join() === "3", "a future embargo and chosen journalists are kept");
  const all = [{ id: 1, brandIds: [1], unsubscribedAt: null }, { id: 2, brandIds: [1, 2], unsubscribedAt: null }, { id: 3, brandIds: [1], unsubscribedAt: new Date() }, { id: 4, brandIds: [2], unsubscribedAt: null }];
  ok(releaseRecipients(all, 1, []).map(x => x.id).join() === "1,2", "with none chosen, everyone on the brand's list who hasn't unsubscribed");
  ok(releaseRecipients(all, 1, [2, 3, 4]).map(x => x.id).join() === "2", "chosen ones only if they're on the brand's list and still subscribed");
  const html = releaseEmail({ brand: "PSG <b>", color: "#123456", headline: "New <show>", body: words, embargoUntil: later, contactLine: "Press office", unsubscribeUrl: "https://hub.example.test/u?t=x" });
  ok(/EMBARGOED UNTIL/.test(html) && /New &lt;show&gt;/.test(html) && /PSG &lt;b&gt;/.test(html) && /ENDS/.test(html) && /Unsubscribe/.test(html) && /Press contact: Press office/.test(html), "the email says the embargo, ENDS, the press contact and how to unsubscribe, with nothing unescaped");
  ok(/FOR IMMEDIATE RELEASE/.test(releaseEmail({ brand: "PSG", color: null, headline: "H", body: words, embargoUntil: null, contactLine: null, unsubscribeUrl: "#" })), "without an embargo it's for immediate release");
  const txt = releaseText({ headline: "H", body: "**Bold** and [our site](https://example.test/x)\n\n## Notes to editors", embargoUntil: null, contactLine: "Press office" });
  ok(/^FOR IMMEDIATE RELEASE\n\nH\n\nBold and our site \(https:\/\/example\.test\/x\)/.test(txt) && /Notes to editors/.test(txt) && !/##|\*\*/.test(txt) && /ENDS\n\nPress contact: Press office$/.test(txt), "the plain-text copy has no formatting marks");
  ok(/Never invent/.test(RELEASE_SYSTEM) && /never write a quote yourself/.test(RELEASE_SYSTEM) && /The facts:\n"""\nfacts here/.test(releasePrompt({ brand: "PSG", voice: null, guidance: null, facts: "facts here" })), "the bot is given only the facts and told never to invent or write quotes");
  ok(cleanRelease({ headline: "“A headline”", body: words })?.headline === "A headline" && cleanRelease({ headline: "H", body: "short" }) === null && cleanRelease(null) === null, "the bot's draft is checked");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const brand = await db.marketingBrand.findFirst({ where: { approvers: { none: {} } }, orderBy: { id: "asc" }, select: { id: true } });
  const started = new Date();
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    ok((await m("/api/marketing/press")).status === 403 && (await m("/api/marketing/media")).status === 403, "people without Marketing can't see press releases or the media list");
    ok(!!brand, "a brand with no named approvers (admins approve) to test with");
    if (!brand) return;

    let r = await send(a, "/api/marketing/media", "POST", { name: `${tag} Jo`, email: `${tag.toLowerCase()}.jo@example.test`, outlet: "The Stage", brandIds: [brand.id], why: "Covers technical theatre" });
    const jo = await json(r);
    ok(r.status === 201 && jo.brandIds.join() === String(brand.id) && !("token" in jo), "a journalist is added (their unsubscribe token isn't shown)");
    ok((await send(a, "/api/marketing/media", "POST", { name: `${tag} Jo again`, email: `${tag.toLowerCase()}.jo@example.test`, brandIds: [brand.id], why: "Covers theatre" })).status === 409, "only once per email");
    r = await send(a, "/api/marketing/media", "POST", { name: `${tag} Sam`, email: `${tag.toLowerCase()}.sam@example.test`, brandIds: [brand.id], why: "Covers live events" });
    const sam = await json(r);
    ok((await json(await a("/api/marketing/media"))).some(x => x.id === sam.id), "the media list shows them");

    ok((await send(a, "/api/marketing/press", "POST", { brandId: brand.id, headline: "H", body: "short" })).status === 400, "a release without words is refused");
    r = await send(a, "/api/marketing/press", "POST", { brandId: brand.id, headline: `${tag} New show`, body: words, embargoUntil: later.toISOString(), contactLine: "Press office" });
    const rel = await json(r);
    ok(r.status === 201 && rel.status === "draft", "a release is saved as a draft");
    let d = await json(await a(`/api/marketing/press/${rel.id}`));
    ok(d.to.length >= 2 && d.to.some(x => x.id === jo.id) && /EMBARGOED UNTIL/.test(d.html) && /^EMBARGOED UNTIL/.test(d.text), "it shows who it would go to, the email and a plain-text copy");
    r = await send(a, `/api/marketing/press/${rel.id}`, "PUT", { headline: `${tag} New show`, body: words, embargoUntil: later.toISOString(), mediaIds: [jo.id] });
    ok(r.status === 200 && (await json(await a(`/api/marketing/press/${rel.id}`))).to.map(x => x.id).join() === String(jo.id), "choosing journalists narrows who gets it");
    r = await send(a, `/api/marketing/press/${rel.id}`, "PATCH", { action: "test" });
    ok(r.status === 502 || r.status === 400, "a test can't actually send in tests (Microsoft 365 isn't set up here)");
    ok((await send(m, `/api/marketing/press/${rel.id}`, "PATCH", { action: "approve" })).status === 403, "someone without Marketing can't approve");

    r = await send(a, `/api/marketing/press/${rel.id}`, "PATCH", { action: "approve" });
    d = await json(r);
    ok(r.status === 200 && d.status === "sending" && d.recipients === 1 && (await db.marketingPressSend.count({ where: { releaseId: rel.id } })) === 1, "approved: one send waits for each chosen journalist");
    ok((await send(a, `/api/marketing/press/${rel.id}`, "PATCH", { action: "approve" })).status === 409 && (await send(a, `/api/marketing/press/${rel.id}`, "PUT", { headline: "x", body: words })).status === 409 && (await send(a, `/api/marketing/press/${rel.id}`, "DELETE")).status === 409, "once approved it can't be approved again, changed or deleted");
    ok((await send(a, `/api/marketing/press/${rel.id}`, "PATCH", { action: "cancel" })).status === 200 && (await db.marketingPressRelease.findUnique({ where: { id: rel.id } })).status === "cancelled", "sending can be stopped");

    // Unsubscribing: the link shows a button; pressing it takes them off every list
    const joRow = await db.marketingMediaContact.findUnique({ where: { id: jo.id } });
    r = await anon(`/api/marketing/newsletter/unsubscribe-media?t=${encodeURIComponent(joRow.token)}`);
    ok(r.status === 200 && /<button>Unsubscribe<\/button>/.test(await r.text()) && !(await db.marketingMediaContact.findUnique({ where: { id: jo.id } })).unsubscribedAt, "opening the link doesn't unsubscribe (link scanners), it shows a button");
    r = await anon(`/api/marketing/newsletter/unsubscribe-media`, { method: "POST", body: new URLSearchParams({ t: joRow.token }) });
    ok(r.status === 200 && !!(await db.marketingMediaContact.findUnique({ where: { id: jo.id } })).unsubscribedAt, "pressing it unsubscribes them, without signing in");
    ok((await anon(`/api/marketing/newsletter/unsubscribe-media?t=nope`)).status === 404, "a wrong link says so");

    // A second release to the whole list: Jo has unsubscribed, so only Sam
    r = await send(a, "/api/marketing/press", "POST", { brandId: brand.id, headline: `${tag} Second`, body: words });
    const rel2 = await json(r);
    d = await json(await a(`/api/marketing/press/${rel2.id}`));
    ok(!d.to.some(x => x.id === jo.id) && d.to.some(x => x.id === sam.id) && /FOR IMMEDIATE RELEASE/.test(d.html), "someone who unsubscribed is never sent another");
    ok((await send(a, "/api/marketing/press/draft", "POST", { brandId: brand.id, facts: "too short" })).status === 400, "the bot needs the facts first");
    ok((await send(a, `/api/marketing/press/${rel2.id}`, "DELETE")).status === 200, "a draft can be deleted");
    ok((await send(a, `/api/marketing/media/${sam.id}`, "DELETE")).status === 200 && !(await db.marketingMediaContact.findUnique({ where: { id: sam.id } })), "a journalist can be taken off");
  } finally {
    await db.marketingPressRelease.deleteMany({ where: { headline: { startsWith: tag } } });
    await db.marketingMediaContact.deleteMany({ where: { name: { startsWith: tag } } });
    await db.marketingAudit.deleteMany({ where: { channel: "press", title: { startsWith: tag }, at: { gte: started } } });
  }
});
