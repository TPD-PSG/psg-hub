import { run } from "./lib.mjs";
import { myWeek, pushRecent, idList } from "../lib/myShowsCore.ts";

// Home tidy-ups (14 Dec 2026): My week, pinned shows and recently viewed shows
export default () => run("home-my-week", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  // ── The week, worked out ─────────────────────────────────────────────────────────
  const now = new Date("2026-12-14T09:00:00Z");
  const at = d => new Date(Date.parse("2026-12-14T12:00:00Z") + d * 86400e3).toISOString();
  const week = myWeek([
    { type: "key_date", title: "Tech", production: "ZZ A", productionId: 1, startDate: at(1) },
    { type: "key_date", title: "Not mine", production: "ZZ B", productionId: 2, startDate: at(1) },
    { type: "tour_stop", title: "Leeds", production: "ZZ A", productionId: 1, startDate: at(-2), endDate: at(3) },
    { type: "key_date", title: "Too far", production: "ZZ A", productionId: 1, startDate: at(9) },
    { type: "event", title: "Meeting", production: "ZZ A", productionId: 1, startDate: at(0) },
  ], [{ id: 5, title: "Late one", dueDate: at(-3) }, { id: 6, title: "Due Wednesday", dueDate: at(2), production: { name: "ZZ A" } }], new Set([1]), now);
  ok(week[0]?.label === "Today" && week[0].lines[0].title === "Late one" && week[0].lines[0].late && week[0].lines[1].title === "Leeds", "today: late tasks first, then a tour stop that's already started");
  ok(week[1]?.label === "Tomorrow" && week[1].lines.length === 1 && week[1].lines[0].title === "Tech", "tomorrow: my show's date, not another show's");
  ok(week.some(d => d.lines.some(l => l.title === "Due Wednesday" && l.kind === "task")) && !week.some(d => d.lines.some(l => l.title === "Too far" || l.title === "Meeting")), "a task later in the week; nothing past seven days, and only dates and tour stops");
  ok(pushRecent([3, 2], 3) === null && JSON.stringify(pushRecent([3, 2, 1, 4, 5, 6], 1)) === "[1,3,2,4,5,6]" && pushRecent([1, 2, 3, 4, 5, 6], 9).length === 6, "recently viewed: newest first, no repeats, six at most");
  ok(JSON.stringify(idList([1, "2", 2, -1, "x", 3.5], 8)) === "[1,2]", "only real ids are kept");

  // ── The Hub ─────────────────────────────────────────────────────────────────────
  const made = [];
  const prefs = await db.user.findMany({ where: { id: { in: [member.id, admin.id] } }, select: { id: true, preferences: true } });
  try {
    const a = await login(admin.email), m = await login(member.email);
    for (const n of ["ZZ Home A", "ZZ Home B"]) made.push((await db.production.create({ data: { name: n, type: "Musical" } })).id);
    await db.productionTeam.create({ data: { productionId: made[0], userId: member.id } });
    const [pA, pB] = made;
    ok((await a(`/productions/${pB}`)).status === 200, "the production page opens");
    let p = JSON.parse((await db.user.findUnique({ where: { id: admin.id } })).preferences ?? "{}");
    ok(p.recentProductions?.[0] === pB, "opening a production puts it on your recently viewed list");
    ok((await a("/api/me/starred-productions", { method: "PUT", body: JSON.stringify({ productionId: pA, on: true }) })).ok, "you can pin a production");
    p = JSON.parse((await db.user.findUnique({ where: { id: admin.id } })).preferences ?? "{}");
    ok(p.starredProductions?.[0] === pA, "…and it's kept");
    ok((await m("/api/me/starred-productions", { method: "PUT", body: JSON.stringify({ productionId: pB, on: true }) })).status === 403, "you can't pin a production you can't open");
    ok((await a("/api/me/starred-productions", { method: "PUT", body: JSON.stringify({ productionId: "x", on: true }) })).status === 400, "nonsense is turned back");
    const home = await (await a("/?all=1")).text();
    ok(home.includes("My week") && home.includes("My shows") && home.includes("ZZ Home A") && home.includes("ZZ Home B"), "Home shows My week and My shows, pinned and recent");
    // Renewals and certificates (compliance items they look after, their own H&S tickets)
    const soon = new Date(Date.now() + 10 * 86400e3), gone = new Date(Date.now() - 5 * 86400e3), far = new Date(Date.now() + 200 * 86400e3);
    const items = [
      await db.complianceItem.create({ data: { category: "insurance", name: "ZZ Home liability", expiresAt: soon, ownerId: member.id } }),
      await db.complianceItem.create({ data: { category: "accreditation", name: "ZZ Home lapsed", expiresAt: gone } }),
      await db.complianceItem.create({ data: { category: "policy", name: "ZZ Home far off", expiresAt: far } }),
    ];
    try {
      const ah = await (await a("/?all=1")).text(), mh = await (await m("/?all=1")).text();
      ok(ah.includes("Renewals and certificates") && ah.includes("ZZ Home liability") && ah.includes("Expired") && !ah.includes("ZZ Home far off"), "admins see renewals due soon and expired ones on Home, not far-off ones");
      ok(mh.includes("ZZ Home liability") && !mh.includes("ZZ Home lapsed"), "staff see the ones they own");
    } finally { await db.complianceItem.deleteMany({ where: { id: { in: items.map(i => i.id) } } }); }
    await a("/api/me/starred-productions", { method: "PUT", body: JSON.stringify({ productionId: pA, on: false }) });
    p = JSON.parse((await db.user.findUnique({ where: { id: admin.id } })).preferences ?? "{}");
    ok(!p.starredProductions, "you can unpin it");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    for (const u of prefs) await db.user.update({ where: { id: u.id }, data: { preferences: u.preferences } }).catch(() => {});
    if (made.length) await db.production.deleteMany({ where: { id: { in: made } } }).catch(() => {});
  }
});
