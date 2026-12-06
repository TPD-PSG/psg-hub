import { run } from "./lib.mjs";
import { pickContact, defaultText, requestInput, blocked, requestEmail, validReviewUrl, firstName, sourceLabel, requestStatus } from "../lib/marketingReviewRequestCore.ts";

// Marketing stage 3c (6 Dec 2026): review requests. Only example.test addresses. No email leaves:
// Microsoft mail isn't set up where tests run, so Send fails safely and the request waits with
// "Try again". "Look now" may also draft requests for other work finished lately in this database;
// everything drafted during the test is removed at the end, and none of it is sent.
export default () => run("marketing-review-requests", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Mr${Date.now().toString(36)}`;
  const t = tag.toLowerCase();
  const started = new Date(Date.now() - 1000);
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  ok(pickContact({ recordContacts: [{ name: "Des", email: "des@example.test", role: "designer" }, { name: "Cat", email: "cat@example.test", role: "client" }] })?.email === "cat@example.test", "the record's client contact comes first, not the designer");
  ok(pickContact({ clientContacts: [{ name: "Acc", email: "acc@example.test", role: "Accounts" }, { name: "Pat", email: "Pat@Example.test", role: "Producer" }] })?.email === "pat@example.test", "then the client's people, passing over accounts");
  ok(pickContact({ clientContacts: [{ name: "No", email: null }], fallback: { name: "Typed", email: "typed@example.test" } })?.name === "Typed" && pickContact({ clientContacts: [] }) === null, "then the email typed on the record; else nobody");
  const txt = defaultText({ name: "Sam Lee", brand: "Ours", what: "the panto set" });
  ok(/^Hi Sam,/.test(txt.body) && /the panto set/.test(txt.body) && /honest/.test(txt.body) && !/star/i.test(txt.body), "the default words thank them and ask for an honest review, nothing about stars");
  ok(firstName(null) === "there", "no name: \"Hi there\"");
  ok("error" in requestInput({ subject: "Thanks", body: "Leave us a 5-star review and get 10% discount on your next hire" }) && "error" in requestInput({ subject: "", body: "x".repeat(30) }) && "subject" in requestInput({ subject: " Thank  you ", body: "Thank you for working with us, please review." }), "no offers or star requests (Google's rules), and it needs words");
  ok(blocked({ unsubscribed: true, lastAskedAt: null }) && blocked({ unsubscribed: false, lastAskedAt: new Date(Date.now() - 10 * 86400e3) }) && !blocked({ unsubscribed: false, lastAskedAt: new Date(Date.now() - 100 * 86400e3) }), "never anyone unsubscribed, or asked in the last 90 days");
  const mail = requestEmail({ brand: "Ours <x>", color: null, body: "Hi Sam,\n\nThanks <b>a lot</b>", reviewUrl: "https://g.page/r/abc/review" });
  ok(mail.includes("https://g.page/r/abc/review") && mail.includes("Leave a Google review") && mail.includes("&lt;b&gt;") && mail.includes("Ours &lt;x&gt;") && /ICO/.test(mail), "the email has one button to the review page, and shows the words as typed");
  ok(validReviewUrl("https://g.page/r/abc/review") && validReviewUrl("https://search.google.com/local/writereview?placeid=x") && !validReviewUrl("https://example.test/review") && !validReviewUrl("http://g.page/r/x"), "only Google review links are allowed");
  ok(sourceLabel("hire") === "Hire returned" && requestStatus("sent").label === "Sent", "plain names");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const ent = await db.entity.create({ data: { name: `${tag} Co`, slug: `rr-${t}` } });
  const brand = await db.marketingBrand.create({ data: { name: `${tag} Ours`, entityId: ent.id, sortOrder: -1000, approvers: { create: { userId: admin.id } } } });
  const cl = await db.client.create({ data: { name: `${tag} Client`, type: "venue", contacts: { create: [{ name: "Fin Ance", email: `fin.${t}@example.test`, role: "Accounts" }, { name: "Pat Producer", email: `pat.${t}@example.test`, role: "Producer" }] } } });
  const job = await db.job.create({ data: { number: `J-${tag}`, title: `${tag} Panto set`, entityId: ent.id, clientId: cl.id, status: "complete" } });
  const hire = await db.rentalHire.create({ data: { entityId: ent.id, number: `H-${tag}`, title: `${tag} Gala`, outDate: new Date(Date.now() - 5 * 86400e3), returnDate: new Date(Date.now() - 2 * 86400e3), status: "returned", clientName: "Nobody" } });
  const unsub = await db.marketingContact.create({ data: { email: `pat.${t}@example.test`, consentSource: "hub", token: `${tag}-tok`, brandIds: "[]", confirmedAt: new Date() } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    const c = await login(client.email);
    ok((await m("/api/marketing/review-requests")).status === 403, "people without Marketing can't see review requests");
    ok((await send(c, "/api/marketing/review-requests", "POST")).status === 403, "only admins press Look now");

    let r = await send(a, "/api/marketing/review-requests", "POST");
    const look = await json(r);
    ok(r.status === 200 && look.drafted >= 1 && look.skipped >= 1, "Look now drafts requests for work just finished");
    const jr = await db.marketingReviewRequest.findUnique({ where: { source_sourceId: { source: "job", sourceId: job.id } } });
    ok(jr?.status === "draft" && jr.brandId === brand.id && jr.email === `pat.${t}@example.test` && jr.contactName === "Pat Producer" && /Hi Pat,/.test(jr.body), "a completed job: a draft to the client's producer, for the brand of the company that did it");
    const hr = await db.marketingReviewRequest.findUnique({ where: { source_sourceId: { source: "hire", sourceId: hire.id } } });
    ok(hr?.status === "skipped" && !hr.email && /No client contact/.test(hr.reason ?? ""), "a hire with no email address is noted, not drafted");
    ok(!!(await db.notification.findFirst({ where: { userId: admin.id, kind: "marketing_review_request", title: { contains: tag } } })), "the brand's approver is told");
    ok((await json(await send(a, "/api/marketing/review-requests", "POST"))).drafted === 0 || !(await db.marketingReviewRequest.count({ where: { source: "job", sourceId: job.id, NOT: { id: jr.id } } })), "each piece of work is only drafted once");

    const list = await json(await a("/api/marketing/review-requests"));
    ok(list.requests.some(x => x.id === jr.id) && list.brands.find(b => b.id === brand.id)?.link === null, "the list shows it, and the brand has no review link yet");

    // Changing the words, and the rules on them
    ok((await send(a, `/api/marketing/review-requests/${jr.id}`, "PUT", { subject: "Thanks", body: "Please leave a five-star review for a free hire next time." })).status === 400, "an offer can't be added");
    r = await send(a, `/api/marketing/review-requests/${jr.id}`, "PUT", { subject: `${tag} Thank you`, body: "Hi Pat,\n\nThank you for working with us. A short honest review would help." });
    ok(r.status === 200 && (await json(r)).subject === `${tag} Thank you`, "the words can be changed before it goes");
    const pv = await json(await a(`/api/marketing/review-requests/${jr.id}`));
    ok(/Leave a Google review/.test(pv.html) && /honest review/.test(pv.html), "the preview is the email as it will look");

    // Sending: the approver, a review link, and the person not unsubscribed
    r = await send(a, `/api/marketing/review-requests/${jr.id}`, "PATCH", { action: "send" });
    ok(r.status === 409 && /review link/.test((await json(r)).error ?? ""), "no review link: it can't be sent");
    ok((await send(c, "/api/marketing/review-requests/link", "PUT", { brandId: brand.id, link: "https://g.page/r/x/review" })).status === 403, "only admins set the link");
    ok((await send(a, "/api/marketing/review-requests/link", "PUT", { brandId: brand.id, link: "https://example.test/review" })).status === 400, "and only a Google one");
    ok((await send(a, "/api/marketing/review-requests/link", "PUT", { brandId: brand.id, link: "https://g.page/r/test-link/review" })).status === 200, "an admin adds the brand's review link");
    await db.marketingContact.update({ where: { id: unsub.id }, data: { unsubscribedAt: new Date() } });
    r = await send(a, `/api/marketing/review-requests/${jr.id}`, "PATCH", { action: "send" });
    ok(r.status === 409 && /unsubscribed/.test((await json(r)).error ?? "") && (await db.marketingReviewRequest.findUnique({ where: { id: jr.id } })).status === "skipped", "someone who unsubscribed since is never sent it");
    await db.marketingContact.update({ where: { id: unsub.id }, data: { unsubscribedAt: null } });
    r = await send(a, `/api/marketing/review-requests/${jr.id}`, "PATCH", { action: "reopen" });
    ok(r.status === 200 && (await json(r)).status === "draft", "a skipped one can be reopened");
    const other = await db.marketingBrand.create({ data: { name: `${tag} Other`, approvers: { create: { userId: client.id } } } });
    const otherReq = await db.marketingReviewRequest.create({ data: { brandId: other.id, source: "job", sourceId: -Math.floor(Math.random() * 1e9), title: `${tag} other`, email: `o.${t}@example.test`, subject: "Thanks", body: "Thank you, a review would help.", status: "draft" } });
    ok((await send(a, `/api/marketing/review-requests/${otherReq.id}`, "PATCH", { action: "send" })).status === 403, "only the brand's named approver can send");
    r = await send(a, `/api/marketing/review-requests/${jr.id}`, "PATCH", { action: "send" });
    const after = await db.marketingReviewRequest.findUnique({ where: { id: jr.id } });
    if (process.env.AZURE_CLIENT_SECRET) ok(true, "(mail is set up here: send not checked further)");
    else ok(r.status === 409 && after.status === "failed" && after.lastError, "with mail not set up it fails safely and waits to try again");

    r = await send(a, `/api/marketing/review-requests/${jr.id}`, "PATCH", { action: "skip" });
    ok(r.status === 200 && (await json(r)).status === "skipped", "Don't send");
    ok((await send(a, `/api/marketing/review-requests/${jr.id}`, "PATCH", { action: "boost" })).status === 400 && (await send(a, "/api/marketing/review-requests/99999999", "PATCH", { action: "skip" })).status === 404, "anything else is refused");
  } finally {
    await db.marketingReviewRequest.deleteMany({ where: { createdAt: { gte: started } } });
    await db.notification.deleteMany({ where: { kind: "marketing_review_request", createdAt: { gte: started } } });
    await db.marketingAudit.deleteMany({ where: { title: { contains: tag } } });
    await db.marketingContact.deleteMany({ where: { email: { endsWith: `.${t}@example.test` } } });
    await db.rentalHire.deleteMany({ where: { number: `H-${tag}` } });
    await db.job.deleteMany({ where: { number: `J-${tag}` } });
    await db.client.deleteMany({ where: { name: { startsWith: tag } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    await db.entity.deleteMany({ where: { slug: `rr-${t}` } });
  }
});
