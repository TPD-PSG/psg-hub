import { run } from "./lib.mjs";

// Date ranges can't run backwards (8 Dec 2026): key dates on a production's Schedule, tour stops, the
// production's own dates and crew on a production. Editing only one end is checked against the other.
export default () => run("date-order", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const a = await login(users[3].email);
  const json = r => r.json().catch(() => ({}));
  const send = (url, method, body) => a(url, { method, body: JSON.stringify(body ?? {}) });
  const made = { prod: null, venue: null };
  try {
    made.prod = await db.production.create({ data: { name: "Date order test show", type: "Other", isTour: true } });
    const P = made.prod.id;

    // Key dates (the Schedule tab)
    let r = await send(`/api/productions/${P}/key-dates`, "POST", { type: "fit_up", startDate: "2027-11-25", endDate: "2027-11-03" });
    let d = await json(r);
    ok(r.status === 400 && /before the start/.test(d.error ?? ""), "a key date can't end before it starts");
    r = await send(`/api/productions/${P}/key-dates`, "POST", { type: "fit_up", startDate: "2027-11-25", endDate: "2027-11-25" });
    const kd = await json(r);
    ok(r.status === 200 && kd.id, "one day (same start and end) is fine");
    ok((await send(`/api/key-dates/${kd.id}`, "PUT", { type: "fit_up", startDate: "2027-11-25", endDate: "2027-11-03" })).status === 400, "editing it to run backwards is refused");
    r = await send(`/api/key-dates/${kd.id}`, "PUT", { type: "fit_up", startDate: "2027-11-25", endDate: "2027-12-03" });
    ok(r.status === 200 && (await json(r)).endDate?.startsWith("2027-12-03"), "a proper range saves");

    // Tour stops
    made.venue = await db.venue.create({ data: { name: "Date order test venue", type: "theatre" } });
    r = await send(`/api/productions/${P}/tour-stops`, "POST", { venueId: made.venue.id, performanceStart: "2027-03-10", performanceEnd: "2027-03-05" });
    ok(r.status === 400, "a stop's last show can't be before its first");
    r = await send(`/api/productions/${P}/tour-stops`, "POST", { venueId: made.venue.id, loadInDate: "2027-03-08", endDate: "2027-03-01" });
    ok(r.status === 400, "a stop's get-out can't be before its get-in");
    r = await send(`/api/productions/${P}/tour-stops`, "POST", { venueId: made.venue.id, loadInDate: "2027-03-08", performanceStart: "2027-03-09", performanceEnd: "2027-03-13", endDate: "2027-03-13" });
    const stop = await json(r);
    ok(r.status === 201, "a stop in the right order saves");
    ok((await send(`/api/tour-stops/${stop.id}`, "PUT", { loadInDate: "2027-03-20" })).status === 400, "moving only the get-in past the get-out is refused");

    // The production's own dates
    ok((await send(`/api/productions/${P}`, "PUT", { name: "Date order test show", startDate: "2027-06-01", endDate: "2027-05-01" })).status === 400, "a production can't close before it opens");
  } finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.venue) await db.venue.delete({ where: { id: made.venue.id } }).catch(() => {});
  }
});
