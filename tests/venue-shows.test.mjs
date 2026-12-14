import { run } from "./lib.mjs";
import { venueVisits } from "../lib/venueHistoryCore.ts";

// Venues: past shows at this venue (14 Dec 2026)
export default () => run("venue-shows", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const d = s => new Date(`${s}T00:00:00Z`);
  const v = venueVisits([
    { productionId: 1, name: "A", company: "PSG", from: d("2026-01-05"), to: d("2026-02-01"), kind: "show" },
    { productionId: 1, name: "A", company: "PSG", from: d("2026-03-01"), to: d("2026-03-07"), kind: "tour" },
    { productionId: 2, name: "B", company: null, from: d("2026-12-10"), to: d("2026-12-20"), kind: "show" },
    { productionId: 3, name: "C", company: null, from: d("2027-02-01"), to: null, kind: "show" },
  ], d("2026-12-14"));
  ok(v.length === 3 && v.filter(x => x.productionId === 1).length === 1 && v.find(x => x.productionId === 1).kind === "tour", "a show touring here is listed once, with the tour stop's dates");
  ok(v[0].name === "C" && v[0].when === "coming" && v[1].when === "now" && v[2].when === "past", "newest first, marked coming, on now or past");
  const tag = Date.now().toString(36).slice(-5);
  const made = {};
  try {
    made.venue = await db.venue.create({ data: { name: `ZZ History Hall ${tag}`, type: "theatre" } });
    made.p1 = await db.production.create({ data: { name: `ZZ Past Show ${tag}`, type: "play", status: "closed", venueId: made.venue.id, startDate: d("2025-05-01"), endDate: d("2025-06-01") } });
    made.p2 = await db.production.create({ data: { name: `ZZ Tour Show ${tag}`, type: "musical", status: "planning" } });
    await db.tourStop.create({ data: { productionId: made.p2.id, venueId: made.venue.id, startDate: d("2027-03-01"), endDate: d("2027-03-06") } });
    const a = await login(admin.email), f = await login(freelancer.email);
    const j = await (await a(`/api/venues/${made.venue.id}/history`)).json();
    ok(j.visits?.length === 2 && j.visits[0].name === `ZZ Tour Show ${tag}` && j.visits[0].kind === "tour" && j.visits[1].when === "past", "a venue lists shows based there and tour stops there");
    ok((await f(`/api/venues/${made.venue.id}/history`)).status === 403, "PSG staff only");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    for (const k of ["p1", "p2"]) if (made[k]) await db.production.delete({ where: { id: made[k].id } }).catch(() => {});
    if (made.venue) await db.venue.delete({ where: { id: made.venue.id } }).catch(() => {});
  }
});
