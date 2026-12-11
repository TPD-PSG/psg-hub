import { run, BASE } from "./lib.mjs";
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/package.json");
const ExcelJS = require("exceljs");

// Production schedules (11 Dec 2026, replacing call sheets): crew numbers as changes with people on
// and hours worked out, several schedules per show each with its own columns, days added blank or
// copied, the version going up when it's sent again after a change, and importing a spreadsheet
// laid out like PSG's own (Curious Incident, V6.0).

const T = (h, m = 0) => new Date(Date.UTC(1899, 11, 30, h, m)); // how Excel stores a time

/** A workbook in the same layout as PSG's schedules: info tab, then a tab per day. */
export async function psgWorkbook() {
  const wb = new ExcelJS.Workbook();
  const info = wb.addWorksheet("INFO SHEET");
  [["Production Title", "PS test show"], ["Venue", "PS test venue"], [], ["Schedule Version", "V 6.0"], ["Production Manager", "PS test PM"]]
    .forEach((r, i) => { if (r.length) { info.getCell(3 + i, 2).value = r[0]; info.getCell(3 + i, 3).value = r[1]; } });
  const groups = ["Production Staff", "Production Staff", "Show Staff", "Venue Staff", "Venue Staff"];
  const roles = ["PM", "LX\nProg", "Stage\nMgmt", "Stage", "Flys"];
  const day = (name, dateText, rows) => {
    const ws = wb.addWorksheet(name);
    ws.getCell("B2").value = { formula: "INFO!C3", result: { error: "#VALUE!" } };
    ws.getCell("C2").value = "PS test show";
    ws.getCell("D2").value = "The times on this schedule are approximate and subject to change.";
    ws.getCell("D3").value = "Cast calls will be sent out by Company Management and distributed separately.";
    ws.getCell("B6").value = "PRODUCTION SCHEDULE "; ws.getCell("C6").value = "V 6.0";
    ws.getCell("B7").value = "PRODUCTION MANAGER"; ws.getCell("C7").value = "PS test PM";
    for (const r of [8, 9]) { ws.getCell(r, 2).value = "Date / Time"; ws.getCell(r, 3).value = "Action"; }
    roles.forEach((l, i) => { ws.getCell(8, 4 + i).value = groups[i]; ws.getCell(9, 4 + i).value = l; });
    ws.getCell(8, 9).value = "Notes"; ws.getCell(9, 9).value = "Notes";
    ws.getCell("B10").value = dateText;
    let r = 12;
    for (const [time, action, counts = [], note] of rows) {
      if (time) ws.getCell(r, 2).value = time;
      ws.getCell(r, 3).value = action;
      counts.forEach((n, i) => { if (n) ws.getCell(r, 4 + i).value = n; });
      if (note) ws.getCell(r, 9).value = note;
      r++;
    }
  };
  day("Wed 26th Aug", "Wed 26th August 2026", [
    [T(9), "Venue Access", [1, 0, 0, 6, 2]],
    [null, "CDM/Toolbox Talk"],
    [T(9, 5), "Commence Load In"],
    [T(13), "Lunch Break"],
    [T(19), "Plotting", [0, 1, 0, -2, 0], "Ned and Eleanor to be in the space"],
    [T(22), "Call Ends"],
    [null, "People on (most at once)", [1, 1, 0, 6, 2]],
    [null, "Haulage"],
    [null, "09:00 - SVL 2 - Lighting"],
  ]);
  day("Sun 30th Aug", "Sun 30th August 2026", [[null, "BANK HOLIDAY - NO CALLS"]]);
  day("Thurs 27th Aug", "Thurs 27th August 2026", [[T(9), "Venue Access", [2, 0, 1]], [T(12), "Call Ends"]]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export default () => run("production-schedules", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, , admin] = users;
  const N = "PS test";
  try {
    // ── Numbers and totals ──
    const g = await import("../lib/scheduleGrid.ts");
    const cols = [{ id: "a", group: "Venue Staff", label: "Stage" }, { id: "b", group: "Venue Staff", label: "LX" }];
    const rows = g.cleanRows([
      { time: "9", action: "Venue access", counts: { a: 6, b: "2" } },
      { time: "0905", action: "Load in" },
      { time: "13:00", action: "Lunch", counts: { a: -2 } },
      { action: "no time: still 13:00", counts: { b: 1 } },
      { time: "19.00", action: "LX call ends", counts: { b: -3 } },
      { time: "22:00", action: "Call ends" },
    ]);
    ok(rows && rows[0].time === null && rows[1].time === "09:05" && rows[4].time === "19:00", "times read as 0905 or 19.00; a bare 9 isn't a time");
    rows[0].time = "09:00";
    const t = g.dayTotals(rows, cols);
    ok(t.byColumn.a.peak === 6 && t.byColumn.b.peak === 3, "people on: the most at once per role (numbers are changes)");
    // Stage: 6 from 9–13 (24h), 4 from 13–22 (36h) = 60; LX: 2 from 9–13 (8h), 3 from 13–19 (18h) = 26
    ok(t.byColumn.a.hours === 60 && t.byColumn.b.hours === 26 && t.hours === 86, "hours: people on × time until the next time, last time ends the call");
    ok(t.byColumn.b.from === "09:00" && t.byColumn.b.to === "19:00" && t.start === "09:00" && t.end === "22:00", "the call runs from the first time to the last");
    const late = g.dayTotals(g.cleanRows([{ time: "22:00", action: "Get out", counts: { a: 2 } }, { time: "02:00", action: "Ends" }]), cols);
    ok(late.byColumn.a.hours === 8, "a call running past midnight counts on into the next day");
    ok(g.cleanRows([{ counts: { a: 1.5, b: 0, c: "x" } }])[0].counts.a === undefined && g.cleanRows("x") === null, "only whole, non-zero numbers are kept; junk is refused");
    ok(g.usedColumns(rows, [...cols, { id: "z", group: "Show Staff", label: "WHAM" }]).length === 2, "a printed day shows only roles with numbers that day");

    // ── Reading a spreadsheet like PSG's ──
    const imp = await import("../lib/scheduleImport.ts");
    const read = await imp.readScheduleWorkbook(await psgWorkbook());
    ok(read.title === "PS test show" && read.venue === "PS test venue" && read.version === 6 && read.managerName === "PS test PM", "the info tab gives the show, venue, version 6 and the PM");
    ok(read.columns.length === 5 && read.columns[1].label === "LX Prog" && read.columns[1].group === "Production Staff", "roles come in under their groups, line breaks tidied");
    ok(read.days.map(d => d.date).join() === "2026-08-26,2026-08-27,2026-08-30", "each tab is a day, in date order");
    const wed = read.days[0];
    ok(wed.rows[0].time === "09:00" && wed.rows[1].time === null && wed.rows[2].time === "09:05", "Excel times come in as 09:00; a row under a time has none");
    ok(wed.rows[4].note === "Ned and Eleanor to be in the space" && Object.values(wed.rows[4].counts).includes(-2), "notes and minus numbers come in");
    ok(wed.rows.length === 6 && !wed.rows.some(r => /people on/i.test(r.action)), "the Hub's own totals lines aren't read in as rows");
    ok(wed.extra === "Haulage\n09:00 - SVL 2 - Lighting" && !wed.rows.some(r => /SVL/.test(r.action)), "the Haulage block goes under the day, not in the rows");
    ok(read.days[2].noCalls && /bank holiday/i.test(read.days[2].label), "a day with only 'No calls' is a no-calls day");
    ok(/approximate/.test(read.headerNotes) && /Cast calls/.test(read.headerNotes), "the standing notes beside the header come in");
    ok(imp.dateOf("Thurs 3rd Sept 2026") === "2026-09-03" && imp.dateOf("Fri 11th Sept", 2026) === "2026-09-11" && imp.dateOf("31 Feb 2026") === null, "dates read as 'Thurs 3rd Sept 2026'; impossible ones refused");

    // ── The API ──
    const a = await login(admin.email);
    let r = await a("/api/productions/1/production-schedules", { method: "POST", body: JSON.stringify({ name: `${N} fit-up`, from: "2099-08-26", to: "2099-08-28", managerName: `${N} PM` }) });
    const s1 = await r.json();
    ok(r.status === 201 && s1.days.length === 3 && s1.days[0].date === "2099-08-26" && s1.version === 1, "a new schedule gets a day for each date");
    ok(s1.columns.some(c => c.group === "Local Crew (Supplier)") && /approximate/.test(s1.headerNotes), "it starts from PSG's standard columns and notes");
    r = await a("/api/productions/1/production-schedules", { method: "POST", body: JSON.stringify({ name: `${N} bad`, from: "2099-08-28", to: "2099-08-26" }) });
    ok(r.status === 400, "a last day before the first is refused");

    // Its own columns; a second schedule starts from the last one's
    const myCols = [{ id: "x1", group: "Venue Staff", label: "Stage" }, { id: "x2", group: "Show Staff", label: "SM" }];
    r = await a(`/api/production-schedules/${s1.id}`, { method: "PUT", body: JSON.stringify({ columns: myCols, venue: `${N} venue` }) });
    ok(r.ok && (await r.json()).columns.length === 2, "a schedule's columns can be changed");
    r = await a("/api/productions/1/production-schedules", { method: "POST", body: JSON.stringify({ name: `${N} second` }) });
    const s2 = await r.json();
    ok(s2.columns.length === 2 && s2.days.length === 0 && s2.managerName === `${N} PM`, "a second schedule starts from the show's last one's columns and PM");
    await a(`/api/production-schedules/${s2.id}`, { method: "PUT", body: JSON.stringify({ columns: [{ id: "y", group: "Venue Staff", label: "Flys" }] }) });
    const both = await (await a("/api/productions/1/production-schedules")).json();
    ok(both.find(x => x.id === s1.id).columns.length === 2 && both.find(x => x.id === s2.id).columns[0].label === "Flys", "each schedule keeps its own columns");

    // A day's rows, copying it, no calls
    const d1 = s1.days[0];
    r = await a(`/api/production-schedule-days/${d1.id}`, { method: "PUT", body: JSON.stringify({ rows: [{ time: "09:00", action: "Venue access", counts: { x1: 6 } }, { time: "22:00", action: "Call ends" }], extra: "Haulage: SVL 1" }) });
    const saved = await r.json();
    ok(r.ok && saved.rows[0].counts.x1 === 6 && saved.rows[0].id, "a day's rows save, each with its own id");
    r = await a(`/api/production-schedules/${s1.id}/days`, { method: "POST", body: JSON.stringify({ copyFrom: d1.id }) });
    ok(r.status === 201 && (await r.json()).date === "2099-08-29", "a new day goes after the last one");
    r = await a(`/api/production-schedules/${s1.id}/days`, { method: "POST", body: JSON.stringify({ date: "2099-08-27" }) });
    ok(r.status === 409, "the same date twice on a schedule is refused");
    r = await a(`/api/production-schedules/${s2.id}/days`, { method: "POST", body: JSON.stringify({ date: "2099-08-27", copyFrom: d1.id }) });
    ok(r.status === 400, "a day can't be copied from another schedule");
    let s1now = (await (await a("/api/productions/1/production-schedules")).json()).find(x => x.id === s1.id);
    const copy = s1now.days.find(d => d.date === "2099-08-29");
    ok(copy.rows.length === 2 && copy.rows[0].counts.x1 === 6 && copy.rows[0].id !== saved.rows[0].id && copy.extra === "Haulage: SVL 1", "a copied day brings its rows and box, with new row ids");
    r = await a(`/api/production-schedule-days/${s1.days[1].id}`, { method: "PUT", body: JSON.stringify({ noCalls: true, label: "Bank holiday - no calls" }) });
    ok((await r.json()).noCalls === true, "a day can be marked no calls");
    r = await a(`/api/production-schedule-days/${d1.id}`, { method: "PUT", body: JSON.stringify({ date: "2099-08-27" }) });
    ok(r.status === 409, "moving a day onto another day's date is refused");

    // Dragging days: contents move, dates stay put (on the second schedule, so versions below aren't touched)
    const m1 = await (await a(`/api/production-schedules/${s2.id}/days`, { method: "POST", body: JSON.stringify({ date: "2099-09-01" }) })).json();
    const m2 = await (await a(`/api/production-schedules/${s2.id}/days`, { method: "POST", body: JSON.stringify({ date: "2099-09-02" }) })).json();
    const m3 = await (await a(`/api/production-schedules/${s2.id}/days`, { method: "POST", body: JSON.stringify({ date: "2099-09-03" }) })).json();
    r = await a(`/api/production-schedules/${s2.id}/days`, { method: "PUT", body: JSON.stringify({ order: [m3.id, m1.id, m2.id] }) });
    const s2days = (await (await a("/api/productions/1/production-schedules")).json()).find(x => x.id === s2.id).days;
    ok(r.ok && s2days.map(d => `${d.id}@${d.date}`).join() === `${m3.id}@2099-09-01,${m1.id}@2099-09-02,${m2.id}@2099-09-03`, "dragging the last day first: it takes the first date and the others move one along");
    r = await a(`/api/production-schedules/${s2.id}/days`, { method: "PUT", body: JSON.stringify({ order: [m3.id, m1.id] }) });
    ok(r.status === 409, "a reorder that leaves a day out is refused");

    // Versions: only a change after sending makes the next send a new version
    await db.productionSchedule.update({ where: { id: s1.id }, data: { sentAt: new Date(Date.now() + 5_000), version: 3 } });
    s1now = (await (await a("/api/productions/1/production-schedules")).json()).find(x => x.id === s1.id);
    ok(s1now.changedSinceSent === false && s1now.nextVersion === 3, "unchanged since sending: the next send is the same version");
    await db.productionSchedule.update({ where: { id: s1.id }, data: { sentAt: new Date(Date.now() - 60_000) } });
    await a(`/api/production-schedule-days/${d1.id}`, { method: "PUT", body: JSON.stringify({ extra: "Haulage: SVL 1 and 2" }) });
    s1now = (await (await a("/api/productions/1/production-schedules")).json()).find(x => x.id === s1.id);
    ok(s1now.changedSinceSent === true && s1now.nextVersion === 4, "changed after sending: the next send is the next version");

    // Emailing: staff only, a tick-list, the right version and a real PDF
    const pv = await (await a(`/api/production-schedules/${s1.id}/send`)).json();
    ok(pv.version === 4 && Array.isArray(pv.people) && !JSON.stringify(pv).includes("@example.test"), "who it can go to comes without anyone's email address");
    const f = await login(free.email);
    ok((await f(`/api/production-schedules/${s1.id}/send`)).status === 403, "freelancers on the show can't email it");
    const pdf = Buffer.from("%PDF-1.4 test").toString("base64");
    r = await a(`/api/production-schedules/${s1.id}/send`, { method: "POST", body: JSON.stringify({ pdf: "bm90IGEgcGRm", version: 4, extra: ["ps-a@example.test"] }) });
    ok(r.status === 400, "something that isn't a PDF isn't sent");
    r = await a(`/api/production-schedules/${s1.id}/send`, { method: "POST", body: JSON.stringify({ pdf, version: 3, extra: ["ps-a@example.test"] }) });
    ok(r.status === 409, "a PDF made for the wrong version isn't sent");
    r = await a(`/api/production-schedules/${s1.id}/send`, { method: "POST", body: JSON.stringify({ pdf, version: 4, extra: ["not an email"] }) });
    ok(r.status === 400, "a typed address that isn't an email is refused");
    if (!pv.mailReady) {
      r = await a(`/api/production-schedules/${s1.id}/send`, { method: "POST", body: JSON.stringify({ pdf, version: 4, extra: ["ps-a@example.test"] }) });
      ok(r.status === 503, "with email not set up, sending says so");
    }

    // Duplicating for the next venue: days move to the new first day, the copy starts at V1
    r = await a(`/api/production-schedules/${s1.id}/duplicate`, { method: "POST", body: JSON.stringify({ name: `${N} Bristol`, venue: `${N} Bristol venue`, from: "2099-09-10" }) });
    const dupe = await r.json();
    const src = (await (await a("/api/productions/1/production-schedules")).json()).find(x => x.id === s1.id);
    const shifted = src.days.map(d => new Date(Date.parse(`${d.date}T00:00:00Z`) + 15 * 86_400_000).toISOString().slice(0, 10));
    ok(r.status === 201 && dupe.days.map(d => d.date).join() === shifted.join() && dupe.days[0].date === "2099-09-10", "a duplicate keeps the days' pattern, moved to start on the new first day");
    const dFirst = dupe.days[0], sFirst = src.days[0];
    ok(dFirst.rows.length === sFirst.rows.length && dFirst.rows[0].counts.x1 === 6 && dFirst.rows[0].id !== sFirst.rows[0].id && dFirst.extra === sFirst.extra, "rows, crew numbers and the box under the day come across, with new row ids");
    ok(dupe.days[1].noCalls === true && dupe.columns.length === 2 && dupe.headerNotes === src.headerNotes, "no-calls days, columns and standing notes come across");
    ok(dupe.version === 1 && !dupe.lastSend && dupe.venue === `${N} Bristol venue` && dupe.managerName === src.managerName, "the copy has its own venue, keeps the PM and starts at version 1 with nothing sent");
    r = await a(`/api/production-schedules/${s1.id}/duplicate`, { method: "POST", body: JSON.stringify({ name: `${N} same dates` }) });
    const same = await r.json();
    ok(same.days[0].date === src.days[0].date && same.venue === src.venue, "with no new first day or venue, it keeps the same dates and venue");
    ok((await a(`/api/production-schedules/${s1.id}/duplicate`, { method: "POST", body: JSON.stringify({ name: " " }) })).status === 400, "a duplicate needs a name");

    // Who can see it
    const c = await login(client.email);
    ok((await c(`/api/production-schedules/${s1.id}`)).status !== 200 && (await c("/api/productions/1/production-schedules")).status !== 200, "someone not on the show can't see its schedules");
    ok((await f("/api/productions/1/production-schedules")).status === 200, "crew on the show can see them");

    // Importing the spreadsheet
    const fd = new FormData();
    fd.append("file", new Blob([await psgWorkbook()]), "Production Schedule V6.0.xlsx");
    r = await fetch(`${BASE}/api/productions/1/production-schedules/import`, { method: "POST", body: fd, headers: { cookie: a.cookie } });
    const imported = await r.json();
    ok(r.status === 201 && imported.schedule.name === "PS test venue" && imported.schedule.version === 6 && imported.days === 3, "importing makes a schedule named after the venue, at version 6, with 3 days");
    ok(imported.schedule.columns.length === 5 && imported.schedule.days[0].rows[0].action === "Venue Access", "with its columns and rows");
    const bad = new FormData();
    bad.append("file", new Blob(["hello"]), "notes.txt");
    r = await fetch(`${BASE}/api/productions/1/production-schedules/import`, { method: "POST", body: bad, headers: { cookie: a.cookie } });
    ok(r.status === 400, "a file that isn't .xlsx is refused");

    r = await a(`/api/production-schedules/${s2.id}`, { method: "DELETE" });
    ok(r.ok && !(await db.productionSchedule.findUnique({ where: { id: s2.id } })), "a schedule can be deleted");
  } finally {
    await db.productionSchedule.deleteMany({ where: { OR: [{ name: { startsWith: N } }, { venue: { startsWith: N } }] } });
  }
});
