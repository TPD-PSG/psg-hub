import { run } from "./lib.mjs";
import { adInput, trackedUrl, customerId, showCustomerId, capState, overTarget, invoiceMonth, monthSettled, sageMatch, invoiceForAccount, createOperations, createdIds, dayRows, totals, shopDomain, attribute, saleFrom, fromAds } from "../lib/marketingAdsCore.ts";
import { adCell, summarise, salesFigures, salesLine } from "../lib/marketingReportsCore.ts";

// Marketing stage 2f (6 Dec 2026): Google Ads. Ads are drafted in the Hub and made in Google once a
// brand approver approves; spend is held to the month's cap; an ad over its highest cost per click for
// 7 days is paused; each month's spend is matched with Google's invoices filed in the Hub (Sage).
// Google itself is never called here: the test brands have no Google Ads connection.
export default () => run("marketing-ads", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Ma${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  const good = { name: "Set builds", headlines: "Theatre set builders\nBespoke scenery\nStoke workshop", descriptions: ["Sets built to tour.", "From drawings to get-in."], finalUrl: "https://example.test/sets", keywords: "Set builders\n\"scenery workshop\"\nset builders", dailyBudget: "15", maxCpc: "2.5" };
  const g = adInput(good);
  ok(g.ad?.headlines.length === 3 && g.ad.keywords.join("|") === "set builders|scenery workshop" && g.ad.dailyBudget === 15 && g.ad.maxCpc === 2.5 && g.ad.matchType === "PHRASE", "an ad is tidied: lines split, keywords cleaned and de-duplicated");
  ok("error" in adInput({ ...good, headlines: "One\nTwo" }) && "error" in adInput({ ...good, headlines: "A\nB\n" + "x".repeat(31) }) && "error" in adInput({ ...good, descriptions: ["Only one"] }), "Google's limits: 3+ headlines of 30 characters, 2+ descriptions");
  ok("error" in adInput({ ...good, finalUrl: "http://example.test" }) && "error" in adInput({ ...good, keywords: "" }) && "error" in adInput({ ...good, maxCpc: "20" }) && "error" in adInput({ ...good, dailyBudget: "0" }), "it needs an https page, keywords, a budget and a cost per click within it");
  ok(trackedUrl("https://example.test/sets?x=1", 7) === "https://example.test/sets?x=1&utm_source=google&utm_medium=cpc&utm_campaign=hub-ad-7", "the ad's link carries tracking tags");
  ok(customerId("123-456-7890") === "1234567890" && customerId("12345") === null && showCustomerId("1234567890") === "123-456-7890", "Google Ads account numbers");
  ok(capState(50, 100).level === "ok" && capState(91, 100).level === "near" && capState(100, 100).level === "over" && capState(10, null).level === "none", "spend against the cap: near at 90%, over at 100%");
  const week = (cpc, clicks = 10) => Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-0${i + 1}`, cost: cpc * clicks, clicks }));
  ok(overTarget(week(3), 2.5, "2026-12-07").over && overTarget(week(3), 2.5, "2026-12-07").avgCpc === 3, "7 days over its highest cost per click: paused");
  ok(!overTarget(week(2), 2.5, "2026-12-07").over && !overTarget(week(3).slice(1), 2.5, "2026-12-07").over && !overTarget([...week(3).slice(0, 6), { day: "2026-12-07", cost: 0, clicks: 0 }], 2.5, "2026-12-07").over, "not when under it, or with a day missing or without clicks");
  ok(invoiceMonth("2026-12-04", "monthly") === "2026-11" && invoiceMonth("2026-01-03", "monthly") === "2025-12" && invoiceMonth("2026-12-04", "receipts") === "2026-12", "a monthly invoice pays for the month before; receipts for their own month");
  ok(!monthSettled("2026-11", "2026-12-14", "monthly") && monthSettled("2026-11", "2026-12-15", "monthly") && monthSettled("2026-11", "2026-12-03", "receipts"), "a month settles once its invoices should be in");
  ok(sageMatch(100, 100.5, true).state === "matched" && sageMatch(100, 80, false).state === "waiting" && sageMatch(100, 80, true).state === "gap" && sageMatch(0, 0, true).state === "none", "spend against invoices: matched, waiting, or a gap to check");
  ok(invoiceForAccount("Google Ads account 123-456-7890", "1234567890", true) && !invoiceForAccount("Google Ads account 999-456-7890", "1234567890", true) && invoiceForAccount("anything", "1234567890", false), "a shared Google supplier's invoices are told apart by account number");
  const ops = createOperations("1234567890", { ...g.ad, id: 9, brandName: "PSG" });
  ok(ops.length === 5 + g.ad.keywords.length && ops[1].campaignOperation.create.status === "ENABLED" && ops[1].campaignOperation.create.containsEuPoliticalAdvertising && ops[3].adGroupOperation.create.cpcBidMicros === "2500000" && ops[0].campaignBudgetOperation.create.amountMicros === "15000000", "one request makes the budget, UK search campaign, ad group (bid = highest cost per click), ad and keywords");
  ok(ops[2].campaignCriterionOperation.create.location.geoTargetConstant === "geoTargetConstants/2826", "shown in the UK");
  const ids = createdIds({ mutateOperationResponses: [{ campaignBudgetResult: { resourceName: "customers/1/campaignBudgets/5" } }, { campaignResult: { resourceName: "customers/1/campaigns/6" } }, { adGroupResult: { resourceName: "customers/1/adGroups/7" } }, { adGroupAdResult: { resourceName: "customers/1/adGroupAds/7~8" } }] });
  ok(ids.campaign === "customers/1/campaigns/6" && ids.adGroupAd === "customers/1/adGroupAds/7~8", "the made campaign and ad are read from Google's reply");
  const rows = dayRows([{ segments: { date: "2026-12-01" }, metrics: { costMicros: "12345678", clicks: "4", impressions: "100", conversions: 1 } }]);
  ok(rows[0].cost === 12.35 && rows[0].clicks === 4 && totals(rows).cpc === 3.09, "Google's figures are turned into pounds");
  ok(adCell({ adSpend: 120.4, cap: 400 }) === "£120 of £400 cap" && adCell({ adSpend: null, cap: null }) === "—", "reports show ad spend against the cap");
  const rep = summarise({ kind: "weekly", start: "2026-11-30", end: "2026-12-06", brands: [{ id: 1, name: "PSG", color: null, cap: 400, adSpend: 55 }], posted: [], failed: [], waiting: [], metrics: [] });
  ok(rep.brands[0].adSpend === 55 && !rep.notYet.some(x => /Ad spend/.test(x)), "ad spend is in reports, no longer listed as still to come");

  // Shopify sales
  ok(shopDomain("PSG-Rentals") === "psg-rentals.myshopify.com" && shopDomain("https://psg-rentals.myshopify.com/admin") === "psg-rentals.myshopify.com" && shopDomain("not a shop!") === null, "Shopify shop addresses");
  const at = attribute({ source: "google", medium: "cpc", campaign: "hub-ad-12" });
  ok(at.adId === 12 && at.postId === null && attribute({ campaign: "hub-post-5" }).postId === 5 && attribute({ campaign: "hub-camp-3" }).campaignId === 3 && attribute(null).adId === null, "a sale is traced to a Hub ad, post or campaign by its tags");
  const sale = saleFrom({ id: "gid://shopify/Order/1", createdAt: "2026-12-01T23:30:00Z", currentTotalPriceSet: { shopMoney: { amount: "49.50", currencyCode: "GBP" } }, customerJourneySummary: { lastVisit: { utmParameters: null }, firstVisit: { utmParameters: { source: "google", medium: "cpc", campaign: "hub-ad-4" } } } }, d => d.toISOString().slice(0, 10));
  ok(sale.total === 49.5 && sale.adId === 4 && sale.day === "2026-12-01", "an order becomes a sale; an untagged last visit falls back to the first");
  ok(fromAds({ adId: 4, source: null, medium: null }) && fromAds({ adId: null, source: "google", medium: "cpc" }) && !fromAds({ adId: null, source: "instagram", medium: "social" }), "sales from ads: a Hub ad's tag, or paid Google search");
  const sf = salesFigures([{ day: "2026-12-01", total: 40, fromAds: true }, { day: "2026-12-02", total: 10, fromAds: false }, { day: "2026-11-01", total: 99, fromAds: true }], "2026-11-30", "2026-12-06");
  ok(sf.orders === 2 && sf.total === 50 && sf.fromAds === 40 && /£50\.00 from 2 orders, £40\.00 traced to ads/.test(salesLine(sf)), "reports count online sales and the part from ads");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, approvers: { create: { userId: admin.id } } } });
  const theirs = await db.marketingBrand.create({ data: { name: `${tag} Theirs`, approvers: { create: { userId: member.id } } } });
  const supplier = await db.supplier.create({ data: { name: `${tag} Google Ireland` } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    const c = await login(client.email);
    ok((await m("/api/marketing/ads")).status === 403 && (await c("/api/marketing/ads")).status === 403, "people without Marketing can't see ads");

    let r = await send(a, "/api/marketing/ads", "POST", { ...good, name: `${tag} Sets`, brandId: ours.id });
    const ad = await json(r);
    ok(r.status === 201 && ad.status === "draft" && ad.headlines.length === 3, "an ad is drafted");
    ok((await send(a, "/api/marketing/ads", "POST", { ...good, brandId: ours.id, headlines: "One" })).status === 400 && (await send(a, "/api/marketing/ads", "POST", { ...good, brandId: 99999999 })).status === 400, "a bad ad, or an unknown brand, is refused");
    r = await send(a, `/api/marketing/ads/${ad.id}`, "PUT", { ...good, name: `${tag} Sets`, dailyBudget: "20" });
    ok(r.status === 200 && (await json(r)).dailyBudget === 20, "a draft can be changed");

    // Approval: only the brand's approver; without a Google Ads account it waits, saying why
    const other = await json(await send(a, "/api/marketing/ads", "POST", { ...good, name: `${tag} Theirs`, brandId: theirs.id }));
    ok((await send(a, `/api/marketing/ads/${other.id}`, "PATCH", { action: "approve" })).status === 403, "only the brand's named approver approves its ads, not any admin");
    r = await send(a, `/api/marketing/ads/${ad.id}`, "PATCH", { action: "approve" });
    const appr = await json(r);
    ok(r.status === 200 && appr.status === "approved" && /account number/.test(appr.lastError ?? "") && /account number/.test(appr.note ?? ""), "approved without a Google Ads account: it waits as approved and says what's missing");
    ok((await send(a, `/api/marketing/ads/${ad.id}`, "PUT", good)).status === 409 && (await send(a, `/api/marketing/ads/${ad.id}`, "DELETE")).status === 409, "an approved ad can't be changed or deleted");
    ok(!!(await db.marketingAudit.findFirst({ where: { action: "approved", title: `Ad ${ad.id}` } })), "the approval is in the Marketing record");

    // Settings
    ok((await send(a, "/api/marketing/ads/settings", "PUT", { brandId: ours.id, customerId: "12345" })).status === 400, "an account number must have 10 digits");
    r = await send(a, "/api/marketing/ads/settings", "PUT", { brandId: ours.id, customerId: "", supplierId: supplier.id, billing: "monthly" });
    ok(r.status === 200 && (await json(r)).adsSupplierId === supplier.id, "an admin sets the supplier Google's invoices come from");

    // Spend against the cap and against invoices (the hourly check fills spend in; here it's put in by hand)
    const ym = d => d.toISOString().slice(0, 7);
    const now = new Date();
    const thisMonth = ym(now);
    const lastMonth = ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
    const twoBack = ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)));
    await db.marketingAdBudget.create({ data: { brandId: ours.id, month: thisMonth, cap: 100 } });
    await db.marketingAdSpend.createMany({ data: [
      { brandId: ours.id, day: `${thisMonth}-01`, cost: 92 },
      { brandId: ours.id, day: `${lastMonth}-10`, cost: 150 },
      { brandId: ours.id, day: `${twoBack}-10`, cost: 80 },
    ] });
    await db.companyInvoice.create({ data: { type: "purchase", description: `${tag} Google Ads`, party: "Google", supplierId: supplier.id, netAmount: 150, issueDate: new Date(`${thisMonth}-02T12:00:00Z`), status: "received" } });
    const list = await json(await a("/api/marketing/ads"));
    const b = list.brands.find(x => x.id === ours.id);
    ok(b?.cap?.level === "near" && b.cap.spend === 92 && b.cap.cap === 100, "this month's spend shows against the cap");
    const mm = Object.fromEntries((b?.months ?? []).map(x => [x.month, x]));
    ok(mm[lastMonth]?.state === "matched" && mm[lastMonth].invoiced === 150, "last month's spend matches the invoice dated this month");
    ok(mm[twoBack]?.state === "gap" && mm[twoBack].google === 80 && mm[twoBack].invoiced === 0, "a settled month with no invoice is flagged as a gap");
    ok(list.ads.some(x => x.id === ad.id) && list.google && list.brands.find(x => x.id === ours.id)?.approves === true && list.brands.find(x => x.id === theirs.id)?.approves === false, "the page knows who approves which brand");
    ok((await send(a, "/api/marketing/ads/settings", "PUT", { brandId: ours.id, supplierId: supplier.id, shopDomain: "bad shop!" })).status === 400, "a bad Shopify address is refused");
    r = await send(a, "/api/marketing/ads/settings", "PUT", { brandId: ours.id, supplierId: supplier.id, billing: "monthly", shopDomain: `${tag.toLowerCase()}-shop` });
    ok(r.status === 200 && (await json(r)).shopDomain === `${tag.toLowerCase()}-shop.myshopify.com`, "an admin names the brand's Shopify shop");
    const today = new Date().toISOString().slice(0, 10);
    await db.marketingSale.createMany({ data: [
      { brandId: ours.id, orderId: `${tag}-1`, day: today, total: 60, source: "google", medium: "cpc", campaign: `hub-ad-${ad.id}`, adId: ad.id },
      { brandId: ours.id, orderId: `${tag}-2`, day: today, total: 25, source: "instagram", medium: "social" },
    ] });
    const withSales = await json(await a("/api/marketing/ads"));
    const sb = withSales.brands.find(x => x.id === ours.id);
    ok(sb?.sales?.orders === 2 && sb.sales.total === 85 && sb.sales.fromAds === 60, "the brand shows this month's online sales and those from ads");
    ok(withSales.ads.find(x => x.id === ad.id)?.last30?.sales === 60, "each ad shows the sales traced to it");
    const ov = await json(await a("/api/marketing/overview"));
    ok(ov.tiles?.adSales >= 60, "the Overview shows online sales from ads");
    ok(Array.isArray(ov.tiles?.adSpend) && ov.tiles.adSpend[0] + ov.tiles.adSpend[1] >= 92, "the Overview shows Google Ads spend");

    // Pausing, restarting and ending (an ad not made in Google: only the Hub record changes)
    const live = await db.marketingAd.create({ data: { brandId: ours.id, name: `${tag} Live`, headlines: "[]", descriptions: "[]", finalUrl: "https://example.test", keywords: "[]", dailyBudget: 5, maxCpc: 1, status: "live" } });
    r = await send(a, `/api/marketing/ads/${live.id}`, "PATCH", { action: "pause" });
    ok(r.status === 200 && (await json(r)).status === "paused", "an approver pauses a live ad");
    ok((await send(a, `/api/marketing/ads/${live.id}`, "PATCH", { action: "pause" })).status === 409, "a paused ad can't be paused again");
    r = await send(a, `/api/marketing/ads/${live.id}`, "PATCH", { action: "resume" });
    ok(r.status === 200 && (await json(r)).status === "live", "and restarts it");
    r = await send(a, `/api/marketing/ads/${live.id}`, "PATCH", { action: "end" });
    ok(r.status === 200 && (await json(r)).status === "ended" && !(await json(await a("/api/marketing/ads"))).ads.some(x => x.id === live.id), "an ended ad leaves the list");
    ok((await send(a, `/api/marketing/ads/${live.id}`, "PATCH", { action: "launch" })).status === 400, "anything else is refused");
    ok((await send(a, "/api/marketing/ads/run", "POST")).status === 200 && (await send(m, "/api/marketing/ads/run", "POST")).status === 403, "admins can run the check now (it does nothing without Google)");
    ok((await send(a, `/api/marketing/ads/${other.id}`, "DELETE")).status === 200, "a draft can be deleted");
  } finally {
    await db.companyInvoice.deleteMany({ where: { description: { startsWith: tag } } });
    await db.marketingAudit.deleteMany({ where: { OR: [{ title: { startsWith: tag } }, { brandName: { startsWith: tag } }] } });
    const ads = await db.marketingAd.findMany({ where: { brandId: { in: [ours.id, theirs.id] } }, select: { id: true } });
    await db.marketingAudit.deleteMany({ where: { title: { in: ads.map(x => `Ad ${x.id}`) } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    await db.supplier.deleteMany({ where: { name: { startsWith: tag } } });
  }
});
