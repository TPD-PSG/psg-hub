import { run } from "./lib.mjs";
import { lastPeriod, previousPeriod, due, periodLabel, summarise, change, reportEmail, addDays } from "../lib/marketingReportsCore.ts";

// Marketing stage 2a (6 Dec 2026): the weekly summary and monthly report, the Reports tab and the
// Overview's 30-day figures. No email is ever sent: the only sending check is "nobody set".
export default () => run("marketing-reports", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Mr${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  const wed = new Date("2026-12-09T10:00:00Z");
  ok(JSON.stringify(lastPeriod("weekly", wed)) === JSON.stringify({ start: "2026-11-30", end: "2026-12-06" }), "the weekly summary covers last Monday to Sunday");
  ok(JSON.stringify(lastPeriod("monthly", wed)) === JSON.stringify({ start: "2026-11-01", end: "2026-11-30" }), "the monthly report covers last month");
  ok(previousPeriod("monthly", "2026-03-01", "2026-03-31").start === "2026-02-01" && previousPeriod("monthly", "2026-03-01", "2026-03-31").end === "2026-02-28", "a month compares with the month before");
  ok(due("weekly", new Date("2026-12-07T08:00:00Z")) && due("weekly", wed) && !due("weekly", new Date("2026-12-10T08:00:00Z")), "the weekly goes on Monday, catching up to Wednesday");
  ok(due("monthly", new Date("2026-12-01T08:00:00Z")) && !due("monthly", new Date("2026-12-04T08:00:00Z")), "the monthly goes on the 1st, catching up to the 3rd");
  ok(lastPeriod("weekly", new Date("2026-03-30T00:30:00+01:00")).end === "2026-03-29", "UK time decides the week (just after midnight in summer time)");
  ok(periodLabel("monthly", "2026-11-01", "2026-11-30") === "November 2026", "months are named");
  ok(change(120, 100) === "+20%" && change(90, 100) === "−10%" && change(5, 0) === "new" && change(0, 0) === "", "changes read as percentages");
  const d = summarise({ kind: "weekly", start: "2026-11-30", end: "2026-12-06", brands: [{ id: 1, name: "PSG", color: null, cap: 400 }, { id: 2, name: "TWS", color: null, cap: null }],
    posted: [{ brandId: 1, title: "A", channel: "linkedin", day: "2026-12-01", url: "https://x.test/a" }, { brandId: 1, title: "B", channel: "facebook", day: "2026-12-02", url: null }, { brandId: 1, title: "Old", channel: "linkedin", day: "2026-11-20", url: null }],
    failed: [{ brandId: 2 }], waiting: [],
    metrics: [{ brandId: 1, day: "2026-12-01", reach: 300, engagement: 30, clicks: 3 }, { brandId: 1, day: "2026-11-24", reach: 200, engagement: 40, clicks: 0 }] });
  ok(d.brands[0].posted === 2 && d.brands[0].byChannel.linkedin === 1 && d.brands[1].failed === 1, "posts are counted per brand and channel, in the period only");
  ok(d.brands[0].now.reach === 300 && d.brands[0].before.reach === 200 && d.totals.hasMetrics && !d.brands[1].hasMetrics, "reach compares with the week before");
  const mail = reportEmail(d, "https://hub.test/marketing?tab=reports&report=1");
  ok(/Marketing summary/.test(mail.subject) && /\+50%/.test(mail.html) && /1 failed/.test(mail.html) && /Not in this summary yet/.test(mail.html), "the email shows the figures, changes, failures and what isn't counted yet");
  ok(!reportEmail({ ...d, brands: [{ ...d.brands[0], name: "<b>x</b>" }] }, "x").html.includes("<b>x</b>"), "names are escaped in the email");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const settings0 = await db.marketingSettings.findUnique({ where: { id: 1 } });
  const brand = await db.marketingBrand.create({ data: { name: `${tag} Brand` } });
  const week = lastPeriod("weekly");
  const existed = await db.marketingReport.findUnique({ where: { kind_periodStart: { kind: "weekly", periodStart: week.start } } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    ok((await m("/api/marketing/reports")).status === 403, "staff without Marketing can't see reports");
    ok((await send(m, "/api/marketing/reports", "POST", { kind: "weekly" })).status === 403, "or make them");

    await db.marketingPost.create({ data: { title: `${tag} went out`, status: "posted", channel: "linkedin", brandId: brand.id, publishedAt: new Date(`${week.start}T10:00:00Z`), postedUrl: "https://x.test/p" } });
    await db.marketingMetric.create({ data: { brandId: brand.id, channel: "linkedin", day: addDays(week.start, 1), reach: 777, engagement: 7, clicks: 1 } });
    let r = await send(a, "/api/marketing/reports", "POST", { kind: "weekly" });
    const made = await json(r);
    ok(r.status === 200 && made.id && !made.sent, "an admin can make last week's summary without sending it");
    const one = await json(await a(`/api/marketing/reports/${made.id}`));
    const mine = (one.brands ?? []).find(b => b.id === brand.id);
    ok(mine?.posted === 1 && mine?.now?.reach === 777 && mine?.top?.[0]?.url === "https://x.test/p", "the report counts the post and the channel figures");
    const list = await json(await a("/api/marketing/reports"));
    ok(list.reports?.some(x => x.id === made.id && x.kind === "weekly") && Array.isArray(list.recipients), "the Reports tab lists it with who gets them");
    r = await a(`/api/marketing/reports/${made.id}/pdf`);
    const bytes = Buffer.from(await r.arrayBuffer());
    ok(r.status === 200 && r.headers.get("content-type") === "application/pdf" && bytes.subarray(0, 4).toString() === "%PDF", "it downloads as a PDF");

    ok((await send(a, "/api/marketing/settings", "PUT", { reportUserIds: [client.id] })).status === 400, "reports only go to PSG staff");
    ok((await send(m, "/api/marketing/settings", "PUT", { reportUserIds: [] })).status === 403, "only admins choose who gets them");
    ok((await send(a, "/api/marketing/settings", "PUT", { reportUserIds: [] })).status === 200, "an admin can change who gets them");
    r = await send(a, "/api/marketing/reports", "POST", { kind: "weekly", send: true });
    const s = await json(r);
    ok(r.status === 200 && s.sent?.sent?.length === 0 && /Nobody/.test(s.sent?.skipped ?? "") && !(await db.marketingReport.findUnique({ where: { id: made.id } })).sentAt, "with nobody set, nothing is sent and it stays unsent");

    const ov = await json(await a("/api/marketing/overview"));
    ok(ov.tiles?.hasMetrics === true && ov.tiles.reach[0] >= 777 && ov.tiles.posted[0] >= 0, "the Overview shows real 30-day figures");
  } finally {
    if (!existed) await db.marketingReport.deleteMany({ where: { kind: "weekly", periodStart: week.start } });
    else await db.marketingReport.update({ where: { id: existed.id }, data: { data: existed.data, sentAt: existed.sentAt, sentTo: existed.sentTo } });
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    if (settings0) await db.marketingSettings.update({ where: { id: 1 }, data: { reportUserIds: settings0.reportUserIds } });
  }
});
