import { run } from "./lib.mjs";
import { starNumber, locationPath, validLocation, reviewFrom, startStatus, replyInput, gbpPostBody, reviewFigures, replyPrompt, cleanReply, reviewStatus, REPLY_SYSTEM } from "../lib/marketingGbpCore.ts";

// Marketing stage 3b (6 Dec 2026): Google Business Profile. Google itself is never called here, and
// neither is the bot (Claude): "Draft with the bot" isn't pressed. Approving a reply is checked; with
// no Business Profile connection where tests run, it fails safely and waits with Try again.
export default () => run("marketing-gbp", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Mg${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  ok(starNumber("FIVE") === 5 && starNumber("ONE") === 1 && starNumber("x") === 0, "Google's star words become numbers");
  ok(locationPath("accounts/12", "locations/34") === "accounts/12/locations/34" && locationPath("accounts/x", "locations/34") === null, "a location's full name is built from Google's parts");
  ok(validLocation("accounts/1/locations/2") && !validLocation("accounts/1/locations/2/../x") && !validLocation(""), "only real location names are accepted");
  const r = reviewFrom({ reviewId: "abc", starRating: "FOUR", comment: "(Original)\nGreat crew\n\n(Translated by Google)\nGran equipo", createTime: "2026-12-01T10:00:00Z", reviewer: { displayName: " Jo " } });
  ok(r.reviewId === "abc" && r.rating === 4 && r.comment === "Great crew" && r.reviewer === "Jo" && !r.theirReply, "a Google review is read, keeping only the original words");
  ok(reviewFrom({ name: "accounts/1/locations/2/reviews/zz", reviewer: { isAnonymous: true }, starRating: "FIVE" }).reviewer === "A Google user" && reviewFrom({ name: "accounts/1/locations/2/reviews/zz" }).reviewId === "zz", "anonymous reviewers stay anonymous");
  ok(startStatus("Thanks!") === "replied" && startStatus(null) === "new", "one already answered on Google shows as replied");
  ok("error" in replyInput(" ") && "error" in replyInput("x".repeat(4100)) && replyInput(" Thank you\n\n\n\nJo ").reply === "Thank you\n\nJo", "a reply needs words and fits Google's limit");
  const post = gbpPostBody({ text: "y".repeat(1600), link: "https://example.test/hire", pictureUrl: "https://hub.example.test/p/1" });
  ok(post.summary.length === 1500 && post.callToAction?.url === "https://example.test/hire" && post.media?.[0].sourceUrl === "https://hub.example.test/p/1" && post.languageCode === "en-GB", "a post becomes a Google update: text cut to 1,500, a Learn more button and the picture");
  ok(!gbpPostBody({ text: "Hi", link: "http://example.test", pictureUrl: null }).callToAction && !gbpPostBody({ text: "Hi", link: null, pictureUrl: null }).media, "only https links make a button");
  const f = reviewFigures([{ rating: 5, status: "replied" }, { rating: 4, status: "new" }, { rating: 2, status: "failed" }, { rating: 5, status: "skipped" }]);
  ok(f.count === 4 && f.average === 4 && f.waiting === 2, "a brand's average stars and replies waiting");
  ok(/Never invent facts/.test(REPLY_SYSTEM) && /never ask for a better rating/i.test(REPLY_SYSTEM), "the bot is told never to invent anything or ask for a better rating");
  const p = replyPrompt({ brand: "Ours", voice: "Friendly", guidance: null, reviewer: "Jo", rating: 2, comment: "Late van" });
  ok(/Ours/.test(p) && /2 stars/.test(p) && /Late van/.test(p) && !/null/.test(p), "the bot is given only the review and the brand's notes");
  ok(cleanReply({ reply: ' "Thank you, Jo." ' }) === "Thank you, Jo." && cleanReply({}) === null && cleanReply(null) === null, "the bot's answer is tidied, or refused");
  ok(reviewStatus("replied").label === "Replied" && reviewStatus("nonsense").key === "new", "statuses have plain names");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, gbpLocation: `accounts/9${Date.now() % 1e6}/locations/1`, gbpTitle: "Ours Ltd", gbpReviewUrl: "https://g.page/r/example/review", approvers: { create: { userId: admin.id } } } });
  const other = await db.marketingBrand.create({ data: { name: `${tag} Other`, approvers: { create: { userId: client.id } } } });
  const mk = (brandId, id, rating, extra = {}) => db.marketingReview.create({ data: { brandId, reviewId: `${tag}-${id}`, reviewer: `${tag} Reviewer ${id}`, rating, comment: "Good job", reviewedAt: new Date(), status: "new", ...extra } });
  const a1 = await mk(ours.id, 1, 5);
  const a2 = await mk(ours.id, 2, 2);
  const done = await mk(ours.id, 3, 4, { status: "replied", theirReply: "Thanks!" });
  const o1 = await mk(other.id, 4, 3);
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    ok((await m("/api/marketing/reviews")).status === 403, "people without Marketing can't see reviews");

    let d = await json(await a(`/api/marketing/reviews?brandId=${ours.id}`));
    const card = d.brands.find(b => b.id === ours.id);
    ok(card?.gbpTitle === "Ours Ltd" && card.gbpReviewUrl && card.figures.count === 3 && card.figures.waiting === 2 && card.approves === true, "each brand shows its location, review link, stars and replies waiting");
    ok(d.reviews.length === 2 && d.reviews.every(x => x.brandId === ours.id) && !d.reviews.some(x => x.id === done.id), "the list shows reviews waiting for a reply");
    ok((await json(await a(`/api/marketing/reviews?status=replied&brandId=${ours.id}`))).reviews.some(x => x.id === done.id), "and replied ones when asked");

    // Writing and approving a reply
    ok((await send(a, `/api/marketing/reviews/${a1.id}`, "PATCH", { action: "save", reply: " " })).status === 400, "a reply needs words");
    ok((await send(a, `/api/marketing/reviews/${a1.id}`, "PATCH", { action: "approve" })).status === 409, "nothing to approve before a reply is written");
    let res = await send(a, `/api/marketing/reviews/${a1.id}`, "PATCH", { action: "save", reply: "Thank you, it was a pleasure." });
    let x = await json(res);
    ok(res.status === 200 && x.status === "draft" && x.replyDraft === "Thank you, it was a pleasure." && x.draftedBy === "person", "a reply is saved as a draft");
    ok((await send(a, `/api/marketing/reviews/${o1.id}`, "PATCH", { action: "save", reply: "Thanks" })).status === 200 && (await send(a, `/api/marketing/reviews/${o1.id}`, "PATCH", { action: "approve" })).status === 403, "only the brand's named approver can approve");
    res = await send(a, `/api/marketing/reviews/${a1.id}`, "PATCH", { action: "approve" });
    x = await json(res);
    const g = await db.marketingGoogle.findUnique({ where: { id: 1 }, select: { gbpAllowed: true } });
    if (!g?.gbpAllowed) {
      ok(res.status === 200 && x.status === "failed" && /Business Profile/.test(x.lastError ?? "") && x.note, "approved with Google not connected: it isn't sent, and says why");
      ok(!!(await db.marketingAudit.findFirst({ where: { action: "approved", channel: "google_business", title: `Reply to ${tag} Reviewer 1's review` } })), "the approval is in the audit trail");
      ok((await send(a, `/api/marketing/reviews/${a1.id}`, "PATCH", { action: "retry" })).status === 200, "it can be tried again");
    } else ok(true, "(Google is connected here: approve not checked further, so nothing is posted)");

    // No reply needed, and back
    res = await send(a, `/api/marketing/reviews/${a2.id}`, "PATCH", { action: "skip" });
    ok(res.status === 200 && (await json(res)).status === "skipped", "No reply needed");
    ok(!(await json(await a(`/api/marketing/reviews?brandId=${ours.id}`))).reviews.some(x => x.id === a2.id), "it leaves the waiting list");
    res = await send(a, `/api/marketing/reviews/${a2.id}`, "PATCH", { action: "reopen" });
    ok(res.status === 200 && (await json(res)).status === "new", "and can be reopened");
    ok((await send(a, `/api/marketing/reviews/${done.id}`, "PATCH", { action: "save", reply: "Again" })).status === 409, "one already replied to on Google can't be changed here");
    ok((await send(a, `/api/marketing/reviews/${a2.id}`, "PATCH", { action: "post" })).status === 400 && (await send(a, "/api/marketing/reviews/99999999", "PATCH", { action: "skip" })).status === 404, "anything else is refused");

    // Locations: admins only, and only ones Google listed
    ok((await send(a, "/api/marketing/reviews/settings", "PUT", { brandId: other.id, location: "accounts/1/locations/notreal" })).status === 400, "a made-up location is refused");
    ok((await send(a, "/api/marketing/reviews/settings", "PUT", { brandId: other.id, location: "accounts/123/locations/456" })).status === 400, "only locations the Google account manages can be chosen");
    res = await send(a, "/api/marketing/reviews/settings", "PUT", { brandId: ours.id, location: "" });
    ok(res.status === 200 && !(await db.marketingBrand.findUnique({ where: { id: ours.id } })).gbpLocation, "a location can be cleared");
  } finally {
    await db.marketingAudit.deleteMany({ where: { title: { contains: tag } } });
    await db.marketingReview.deleteMany({ where: { reviewId: { startsWith: tag } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
  }
});
