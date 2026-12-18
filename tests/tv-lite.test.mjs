import { run } from "./lib.mjs";

// TV screen backup for old TV browsers (18 Dec 2026): a plain script turns the pages, ticks the clock,
// reloads and snows when the screen's app code can't run (Toby's office Toshiba).
export default () => run("tv-lite", async ({ db, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { liteScript, liteSnow } = await import("../lib/tvLite.ts");
  const o = { secondsPerPage: 20, seasonal: "limited", seasonMode: null, seasonIntensity: null, today: new Date("2026-12-18T12:00:00Z") };
  const s = liteScript(o);
  let parses = true;
  try { new Function(s); } catch { parses = false; }
  ok(parses && !/=>|`|\blet\b|\bconst\b|\?\?|\?\./.test(s), "the backup script is plain old-style JavaScript an old TV can run");
  ok(/SECS=20/.test(s) && /__tvLive/.test(s) && /location\.reload/.test(s), "it turns pages at the screen's pace, stands down when the app runs, and reloads for fresh information");
  ok(liteSnow(o) > 0 && liteSnow({ ...o, today: new Date("2026-07-01T12:00:00Z") }) === 0 && liteSnow({ ...o, seasonal: "off" }) === 0 && liteSnow({ ...o, seasonMode: "off" }) === 0 && liteSnow({ ...o, seasonMode: "halloween" }) === 0, "it snows only at Christmas, and not when the screen or the Hub turns effects off");
  ok(liteSnow({ ...o, seasonIntensity: "light" }) < liteSnow(o) && liteSnow({ ...o, seasonIntensity: "heavy" }) > liteSnow(o), "the Hub's amount of snow is followed");

  const screen = await db.tvScreen.create({ data: { name: "ZZ Lite test", place: "yard", token: "tv_" + "K".repeat(32), pages: JSON.stringify(["welcome", "today"]), dayStart: "00:00", dayEnd: "23:59" } });
  try {
    const html = await (await anon(`/tv/${screen.token}`)).text();
    ok(/data-tvpage="welcome"/.test(html) && /data-tvpage="today"/.test(html) && /data-tvtime/.test(html) && /window.__tvLive/.test(html), "the screen page carries every page, the clock marks and the backup script");
  } finally {
    await db.tvScreen.delete({ where: { id: screen.id } }).catch(() => {});
  }
});
