import { run } from "./lib.mjs";
import { CLOSE_DOWN, autoTicks, readLesson, readRebook } from "../lib/closeDownCore.ts";
import { checklistItems, applyChange, parseChecklist } from "../lib/advancingChecklistCore.ts";

// A show's Close-down: checklist, lessons, crew and supplier ratings (14 Dec 2026)
export default () => run("show-closedown", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const a0 = autoTicks({ finalReport: true, lessons: 2, crewOnShow: [1, 2], crewRated: [1], suppliersRated: 0 });
  ok(a0.finalReport && a0.lessons && !a0.crewRated && !a0.suppliersRated, "crew rated ticks only once everyone on the show is rated");
  ok(autoTicks({ finalReport: false, lessons: 0, crewOnShow: [1], crewRated: [1, 1], suppliersRated: 1 }).crewRated, "and does once they are");
  const items = checklistItems(parseChecklist(null), { lessons: true }, CLOSE_DOWN);
  ok(items.length === CLOSE_DOWN.length && items.find(i => i.key === "lessons").done && items.find(i => i.key === "lessons").auto, "the close-down checklist uses its own lines and auto ticks");
  let threw = ""; try { applyChange(parseChecklist(null), { tick: "rider_sent" }, null, new Date(), CLOSE_DOWN); } catch (e) { threw = e.message; }
  ok(threw.includes("isn't on"), "advancing lines aren't on the close-down checklist");
  ok(readLesson({ kind: "problem", text: " Late dock ", fix: "Book the dock" }).fix === "Book the dock" && readLesson({ kind: "went_well", text: "x", fix: "y" }).fix === null, "only problems keep a next-time fix");
  threw = ""; try { readRebook("perhaps"); } catch (e) { threw = e.message; }
  ok(threw.includes("book them again"), "rebook must be yes, maybe or no");

  const tag = Date.now().toString(36).slice(-5);
  const made = {};
  try {
    made.prod = await db.production.create({ data: { name: `ZZ Closedown ${tag}`, type: "play", status: "closed" } });
    made.crew = await db.crew.create({ data: { name: `ZZ Crew ${tag}`, discipline: "lx" } });
    await db.productionCrew.create({ data: { productionId: made.prod.id, crewId: made.crew.id, role: "LX" } });
    made.sup = await db.supplier.create({ data: { name: `ZZ Supplier ${tag}` } });
    const a = await login(admin.email), m = await login(member.email), f = await login(freelancer.email);
    const url = `/api/productions/${made.prod.id}/closedown`;
    const post = (who, b) => who(url, { method: "POST", body: JSON.stringify(b) });
    let r = await post(a, { action: "tick", tick: "get_out" });
    let j = await r.json();
    ok(r.ok && j.checklist.done.get_out, "a close-down line is ticked");
    j = await (await post(a, { action: "lesson", kind: "problem", text: "Get-in ran over", fix: "Book the dock earlier" })).json();
    ok(j.lessons.length === 1 && j.auto.lessons, "a lesson is written up and ticks Lessons written up");
    r = await post(a, { action: "rateCrew", crewId: made.crew.id, score: 4, rebook: "no", note: "Late twice" });
    j = await r.json();
    ok(r.ok && j.crew[0].ratings[0].rebook === "no" && j.auto.crewRated, "crew are rated with book again, and Crew rated ticks");
    r = await post(a, { action: "rateCrew", crewId: made.crew.id, score: 5, rebook: "yes" });
    ok((await db.showCrewRating.count({ where: { productionId: made.prod.id } })) === 1, "rating again changes it");
    ok((await post(a, { action: "rateCrew", crewId: 999999, score: 3, rebook: "yes" })).status === 400, "only crew on the show can be rated");
    j = await (await post(a, { action: "rateSupplier", supplierId: made.sup.id, score: 3, note: "Slow quotes" })).json();
    ok(j.suppliers.some(s => s.supplierId === made.sup.id) && j.auto.suppliersRated, "a supplier is rated and listed");
    const prof = await (await a(`/api/crew/${made.crew.id}/ratings`)).json();
    ok(prof.list.some(x => x.href.includes("closedown") && x.rebook === "yes") && prof.rebook.yes === 1, "the rating shows on the crew profile");
    const sr = await (await a("/api/suppliers/ratings")).json();
    ok(sr[made.sup.id]?.count === 1 && sr[made.sup.id].latest[0].note === "Slow quotes", "and the supplier's on the Suppliers page");
    ok((await f(url)).status === 403, "freelancers can't open Close-down");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.crew) await db.crew.delete({ where: { id: made.crew.id } }).catch(() => {});
    if (made.sup) await db.supplier.delete({ where: { id: made.sup.id } }).catch(() => {});
  }
});
