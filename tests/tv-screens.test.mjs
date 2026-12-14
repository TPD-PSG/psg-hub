import { run } from "./lib.mjs";
import { isNight, pageList, screenFields, hm } from "../lib/tvScreenCore.ts";

// TV screens (14 Dec 2026): stage 1, screens in Admin and the screen's own link
export default () => run("tv-screens", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  // ── The rules ────────────────────────────────────────────────────────────────────
  const at = iso => new Date(iso);
  ok(!isNight("07:00", "19:00", at("2026-12-14T12:00:00Z")) && isNight("07:00", "19:00", at("2026-12-14T20:00:00Z")) && isNight("07:00", "19:00", at("2026-12-14T06:59:00Z")), "day hours: on in the day, dimmed before and after (London time)");
  ok(!isNight("07:00", "19:00", at("2026-07-14T06:30:00Z")) && isNight("07:00", "19:00", at("2026-07-14T05:30:00Z")), "summer time is London time");
  ok(!isNight("18:00", "02:00", at("2026-12-14T23:00:00Z")) && isNight("18:00", "02:00", at("2026-12-14T12:00:00Z")) && !isNight("08:00", "08:00", at("2026-12-14T03:00:00Z")), "hours past midnight work; same start and end is always on");
  ok(JSON.stringify(pageList('["welcome","money","nope","welcome"]', "yard", true)) === '["welcome"]' && JSON.stringify(pageList('["money"]', "office", true)) === '["money"]' && pageList('["money"]', "office", false).length === 0, "pages: known ones once each; money only on the office screen when ticked");
  ok("error" in screenFields({ name: "", place: "office" }) && "error" in screenFields({ name: "A", place: "loft" }) && "error" in screenFields({ name: "A", place: "yard", pages: [] }) && "error" in screenFields({ name: "A", place: "yard", dayStart: "7am" }) && hm("23:59") === 1439, "the form turns back a missing name, an unknown place, no pages and wrong times");

  // ── The Hub ─────────────────────────────────────────────────────────────────────
  let id = null;
  try {
    const a = await login(admin.email), m = await login(member.email);
    ok((await m("/api/admin/tv-screens")).status === 403, "only admins see TV screens");
    let r = await a("/api/admin/tv-screens", { method: "POST", body: JSON.stringify({ name: "ZZ Yard screen", place: "yard", pages: ["welcome", "money"], showMoney: true, secondsPerPage: 15 }) });
    const made = await r.json();
    id = made.screen?.id;
    ok(r.status === 201 && /^tv_/.test(made.screen?.token) && made.screen.showMoney === false, "an admin sets up a screen; money is refused away from the office");
    const token = made.screen.token;
    r = await anon(`/api/tv/${token}`);
    const feed = await r.json();
    ok(r.ok && feed.name === "ZZ Yard screen" && feed.secondsPerPage === 15 && JSON.stringify(feed.pages) === '["welcome"]' && !("token" in feed), "the screen's link opens its feed with no login, and only pages that are ready");
    ok((await anon(`/tv/${token}`)).status === 200, "the TV page opens with no login");
    ok((await db.tvScreen.findUnique({ where: { id } })).lastSeenAt != null, "Admin can see when the screen was last on");
    ok((await anon("/api/tv/tv_" + "x".repeat(32))).status === 404 && (await anon("/api/tv/nonsense")).status === 404, "a wrong link opens nothing");
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ newLink: true }) });
    const fresh = (await r.json()).screen?.token;
    ok(fresh && fresh !== token && (await anon(`/api/tv/${token}`)).status === 404 && (await anon(`/api/tv/${fresh}`)).ok, "a new link stops the old one at once");
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ active: false }) });
    ok((await anon(`/api/tv/${fresh}`)).status === 404 && (await (await anon(`/tv/${fresh}`)).text()).includes("switched off"), "a switched-off screen shows nothing but a note");
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "office", showMoney: true, active: true }) });
    ok((await r.json()).screen?.showMoney === true, "the office screen can be allowed money");
    ok((await a(`/api/admin/tv-screens/${id}`, { method: "DELETE" })).ok && !(await db.tvScreen.findUnique({ where: { id } })), "a screen can be deleted");
    id = null;
  } finally {
    if (id) await db.tvScreen.delete({ where: { id } }).catch(() => null);
  }
});
