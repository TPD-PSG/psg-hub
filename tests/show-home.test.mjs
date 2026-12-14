import { run } from "./lib.mjs";
import { nextKeyDate, countdown } from "../lib/showHomeCore.ts";

// The show home card on a production's Overview (14 Dec 2026)
export default () => run("show-home", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const now = new Date("2026-12-14T15:00:00Z");
  const kd = (type, s, e = null, label = null) => ({ type, label, startDate: new Date(`${s}T00:00:00Z`), endDate: e ? new Date(`${e}T00:00:00Z`) : null });
  let n = nextKeyDate([kd("first_rehearsal", "2026-11-01"), kd("press_night", "2027-01-20"), kd("technical_rehearsal", "2027-01-10")], now);
  ok(n.label === "Tech rehearsal" && n.daysAway === 27 && countdown(n) === "In 4 weeks", "the next key date is the soonest one not yet past, with a countdown");
  n = nextKeyDate([kd("rehearsal_period", "2026-12-01", "2026-12-20")], now);
  ok(n.on && n.daysAway === 0 && countdown(n) === "On now", "a key date running now counts as on now");
  n = nextKeyDate([kd("other", "2026-12-15", null, "Model showing")], now);
  ok(n.label === "Model showing" && countdown(n) === "Tomorrow", "its own label wins; tomorrow says Tomorrow");
  ok(nextKeyDate([kd("get_out", "2026-12-01")], now) === null, "nothing coming up is null");

  const tag = Date.now().toString(36).slice(-5);
  let prod;
  try {
    prod = await db.production.create({ data: { name: `ZZ Home Card ${tag}`, type: "play", status: "in-production", internalStatus: "confirmed", sharepointUrl: "https://example.test/folder", keyDates: { create: [{ type: "press_night", startDate: new Date(Date.now() + 10 * 86400e3) }] } } });
    const a = await login(admin.email);
    const j = await (await a(`/api/productions/${prod.id}/overview`)).json();
    ok(j.home?.status === "in-production" && j.home.internalStatus === "confirmed" && j.home.folderUrl === "https://example.test/folder", "the overview carries the status and the folder");
    ok(j.home?.nextKeyDate?.label === "Press night" && j.home.nextKeyDate.daysAway >= 9, "and the next key date");
    await db.production.update({ where: { id: prod.id }, data: { sharepointUrl: "javascript:alert(1)" } });
    const j2 = await (await a(`/api/productions/${prod.id}/overview`)).json();
    ok(j2.home?.folderUrl === null, "a folder link that isn't https is left off");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally { if (prod) await db.production.delete({ where: { id: prod.id } }).catch(() => {}); }
});
