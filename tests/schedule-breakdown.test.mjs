import { run } from "./lib.mjs";

// Schedule breakdown (17 Dec 2026): a simple grid of days × Morning / Afternoon / Evening / Overnight
// on a production's Schedule tab, saved as a whole, several per production.
export default () => run("schedule-breakdown", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { daysBetween, readRows, rowHeading, nextDate, longDay } = await import("../lib/scheduleBreakdown.ts");
  // 29 Jun 2026 is a Monday: a fortnight gets a gap after each Sunday but not after the last day
  const days = daysBetween("2026-06-29", "2026-07-12");
  ok(days.filter(r => r.date).length === 14 && days.filter(r => r.spacer).length === 1 && days[7]?.spacer, "a new breakdown has a row a day, with a gap after the first Sunday");
  ok(daysBetween("2026-07-02", "2026-07-01").length === 0, "a last day before the first gives no rows");
  ok(longDay("2026-06-29") === "Monday, 29 June 2026" && rowHeading({ label: "Pre Rig Day 1", note: "TBC" }) === "Pre Rig Day 1\nTBC", "rows read like the spreadsheet: \"Monday, 29 June 2026\", \"Pre Rig Day 1 / TBC\"");
  ok(nextDate([{ date: "2026-07-05" }, { spacer: true }], 1) === "2026-07-06", "a day added below follows the last date above it");
  const rr = readRows([{ date: "2026-07-05", allDay: " DAY OFF\nDEAD HANGING DAY? ", morning: "dropped", overnight: "Dead hanging", junk: 1 }, { spacer: true, morning: "x" }]);
  ok("rows" in rr && rr.rows[0].allDay === "DAY OFF\nDEAD HANGING DAY?" && !rr.rows[0].morning && rr.rows[0].overnight === "Dead hanging" && !("junk" in rr.rows[0]) && JSON.stringify(rr.rows[1]) === '{"spacer":true}', "a whole-day row keeps its text and overnight, not the sessions it covers; unknown fields are dropped");
  ok("error" in readRows([{ date: "29/06/2026" }]) && "error" in readRows("nope"), "bad dates and non-lists are refused");

  const admin = users[3];
  const a = await login(admin.email);
  const send = (url, method, body) => a(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const prod = await db.production.create({ data: { name: "ZZ Breakdown show", type: "musical" } });
  const other = await db.production.create({ data: { name: "ZZ Breakdown other", type: "musical" } });
  try {
    const B = `/api/productions/${prod.id}/breakdowns`;
    ok((await send(B, "POST", { name: "" })).status === 400, "a breakdown needs a name");
    ok((await send(B, "POST", { name: "X", from: "2026-07-02", to: "2026-07-01" })).status === 400, "the last day can't be before the first");
    let r = await send(B, "POST", { name: "Fit-up and tech", from: "2026-06-29", to: "2026-07-05" });
    let b = await r.json();
    ok(r.status === 201 && b.rows.length === 7 && b.overnight === true, "a breakdown is made with a row for each day");
    const rows = [{ label: "Pre Rig Day 1", note: "TBC", morning: "RIGGING LOAD IN\nFOH", afternoon: "RIGGING LOAD IN\nFOH" }, { spacer: true }, ...b.rows.slice(0, 6), { date: "2026-07-05", allDay: "DAY OFF" }];
    r = await send(`${B}/${b.id}`, "PATCH", { rows, overnight: false, name: "Fit-up" });
    b = await r.json();
    ok(r.status === 200 && b.rows.length === 9 && b.rows[0].morning === "RIGGING LOAD IN\nFOH" && b.rows[8].allDay === "DAY OFF" && b.overnight === false && b.name === "Fit-up", "its rows, name and Overnight column save as a whole");
    ok((await send(`${B}/${b.id}`, "PATCH", { rows: [{ date: "nope" }] })).status === 400, "bad rows aren't saved");
    await send(B, "POST", { name: "Tech week" });
    const list = await (await a(B)).json();
    ok(list.length === 2 && list[0].name === "Fit-up" && list[1].rows.length === 0, "a production can have several, oldest first; one made without dates starts empty");
    ok((await send(`/api/productions/${other.id}/breakdowns/${b.id}`, "PATCH", { name: "Moved" })).status === 404, "a breakdown is only changed through its own production");
    ok((await send(`${B}/${b.id}`, "DELETE")).status === 200 && (await (await a(B)).json()).length === 1, "a breakdown can be deleted");
  } finally {
    await db.production.deleteMany({ where: { id: { in: [prod.id, other.id] } } }).catch(() => {});
  }
});
