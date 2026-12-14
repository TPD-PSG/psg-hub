import { run } from "./lib.mjs";
import { applyChange, checklistItems, parseChecklist, progress, STANDARD } from "../lib/advancingChecklistCore.ts";

// The advancing checklist per tour stop, and for a show's one venue (14 Dec 2026)
export default () => run("advancing-checklist", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  let c = parseChecklist("not json");
  ok(c.extra.length === 0 && Object.keys(c.done).length === 0, "a bad checklist reads as empty");
  let items = checklistItems(c, { riderSent: true, contraIn: true });
  ok(items.find(i => i.key === "rider_sent").done && items.find(i => i.key === "rider_sent").auto && items.find(i => i.key === "contra_in").done && !items.find(i => i.key === "contra_settled").done, "rider sent and contra estimate tick themselves from the Hub");
  c = applyChange(c, { tick: "plans" }, "ZZ Person");
  ok(c.done.plans?.by === "ZZ Person", "ticking a line keeps who ticked it");
  c = applyChange(c, { add: "Pyro licence" }, null);
  ok(c.extra[0].label === "Pyro licence" && checklistItems(c).length === STANDARD.length + 1, "the team can add their own line");
  let threw = ""; try { applyChange(c, { add: "pyro LICENCE" }, null); } catch (e) { threw = e.message; }
  ok(threw.includes("already"), "the same line twice is refused");
  threw = ""; try { applyChange(c, { remove: "plans" }, null); } catch (e) { threw = e.message; }
  ok(threw.includes("Only lines"), "standard lines can't be removed");
  ok(progress(checklistItems(c)).done === 1, "progress counts the ticks");

  const tag = Date.now().toString(36).slice(-5);
  const made = {};
  try {
    made.venue = await db.venue.create({ data: { name: `ZZ Advance Hall ${tag}`, type: "theatre" } });
    made.prod = await db.production.create({ data: { name: `ZZ Advance Tour ${tag}`, type: "play", status: "planning", isTour: true } });
    made.stop = await db.tourStop.create({ data: { productionId: made.prod.id, venueId: made.venue.id, stopNumber: 1 } });
    const a = await login(admin.email), f = await login(freelancer.email);
    let r = await a("/api/advancing-checklist", { method: "POST", body: JSON.stringify({ tourStopId: made.stop.id, tick: "get_in" }) });
    ok(r.ok && (await r.json()).done.get_in, "a tour stop's line is ticked");
    r = await a("/api/advancing-checklist", { method: "POST", body: JSON.stringify({ tourStopId: made.stop.id, add: "Flying rig checked" }) });
    ok(r.ok && parseChecklist((await db.tourStop.findUnique({ where: { id: made.stop.id } })).advancingChecklist).extra.length === 1, "and saved on the stop");
    r = await a("/api/advancing-checklist", { method: "POST", body: JSON.stringify({ tourStopId: made.stop.id, tick: "made_up" }) });
    ok(r.status === 400, "a line that isn't there is refused");
    r = await a("/api/advancing-checklist", { method: "POST", body: JSON.stringify({ productionId: made.prod.id, tick: "email" }) });
    ok(r.ok && parseChecklist((await db.production.findUnique({ where: { id: made.prod.id } })).advancingChecklist).done.email, "a show's one-venue checklist is saved on the production");
    ok((await f(`/api/advancing-checklist?tourStopId=${made.stop.id}`)).status === 403, "someone off the production can't see it");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.venue) await db.venue.delete({ where: { id: made.venue.id } }).catch(() => {});
  }
});
