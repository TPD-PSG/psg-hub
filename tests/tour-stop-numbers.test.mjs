import { run } from "./lib.mjs";

// Tour stop numbers follow the dates (roadmap, Tom, 7 Dec 2026): a stop added out of order takes its
// place by its first day, an undated stop can be moved to a number, removing one closes the gap, and a
// tour numbered the old way can be put in date order in one go.
export default () => run("tour-stop-numbers", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3];
  const a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const send = (url, method, body) => a(url, { method, body: JSON.stringify(body ?? {}) });
  const made = { prod: null, venues: [] };
  try {
    // ── The rule, on its own ─────────────────────────────────────────────────
    const T = await import("../lib/tourStops.ts");
    const s = (id, stopNumber, loadInDate) => ({ id, stopNumber, loadInDate });
    ok(T.properOrder([s(1, 1, "2027-01-04"), s(2, 2, "2027-03-01"), s(3, 3, "2027-02-01")]).map(x => x.id).join() === "1,3,2", "dated stops go in date order");
    ok(T.properOrder([s(1, 1, "2027-01-04"), s(2, 2, null), s(3, 3, "2026-12-01")]).map(x => x.id).join() === "3,2,1", "an undated stop keeps its slot");
    ok(!T.needsRenumber([s(1, 1, "2027-01-04"), s(2, 2, null)]) && T.needsRenumber([s(1, 1, null), s(2, 3, null)]), "gaps count as out of order; 1, 2 in order doesn't");
    ok(JSON.stringify(T.renumbered([s(1, 1, null), s(2, 2, null), s(3, 3, null)], { id: 3, to: 1 })) === "[[3,1],[1,2],[2,3]]", "an undated stop moved to 1 pushes the others down");

    // ── Through the API ──────────────────────────────────────────────────────
    made.prod = await db.production.create({ data: { name: "Tour numbers test show", type: "Other", isTour: true } });
    for (const n of ["TN Test Venue A", "TN Test Venue B", "TN Test Venue C", "TN Test Venue D"]) made.venues.push(await db.venue.create({ data: { name: n, type: "theatre" } }));
    const add = (v, loadInDate) => send(`/api/productions/${made.prod.id}/tour-stops`, "POST", { venueId: v.id, loadInDate }).then(json);
    const list = async () => (await json(await a(`/api/productions/${made.prod.id}/tour-stops`))).map(x => `${x.stopNumber}:${x.venue.name.slice(-1)}`).join(" ");
    const sa = await add(made.venues[0], "2027-01-04");
    const sb = await add(made.venues[1], "2027-03-01");
    ok((await list()) === "1:A 2:B", "stops added in order are 1 and 2");
    const sc = await add(made.venues[2], "2027-02-01");
    ok(sc.stopNumber === 2 && (await list()) === "1:A 2:C 3:B", "a stop added late takes its place by date");
    let r = await send(`/api/tour-stops/${sa.id}`, "PUT", { loadInDate: "2027-04-01" });
    ok(r.status === 200 && (await json(r)).stopNumber === 3 && (await list()) === "1:C 2:B 3:A", "re-dating a stop moves it");
    const sd = await add(made.venues[3], "");
    ok(sd.stopNumber === 4, "an undated stop goes on the end");
    ok((await send(`/api/tour-stops/${sd.id}`, "PUT", { stopNumber: 0 })).status === 400, "a stop number has to be 1 or more");
    r = await send(`/api/tour-stops/${sd.id}`, "PUT", { stopNumber: 2 });
    ok(r.status === 200 && (await list()) === "1:C 2:D 3:B 4:A", "an undated stop can be moved to a number");
    await a(`/api/tour-stops/${sc.id}`, { method: "DELETE" });
    ok((await list()) === "1:D 2:B 3:A", "removing a stop closes the gap");

    // A tour numbered the old way (Tom's example: a stop listed 36 that should be 12)
    await db.tourStop.update({ where: { id: sb.id }, data: { stopNumber: 36 } });
    r = await send(`/api/productions/${made.prod.id}/tour-stops/order`, "POST");
    ok(r.status === 200 && (await json(r)).changed > 0 && (await list()) === "1:D 2:B 3:A", "an out-of-order tour can be put in date order in one go");
    ok((await json(await send(`/api/productions/${made.prod.id}/tour-stops/order`, "POST"))).changed === 0, "doing it again changes nothing");
  } finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    for (const v of made.venues) await db.venue.delete({ where: { id: v.id } }).catch(() => {});
  }
});
