import { run } from "./lib.mjs";
import { addInterval, checkStatus, intervalLabel, occurrences, readAnswers, readCheckInput } from "../lib/hsChecksCore.ts";

// Group Health & Safety, stage 5 (10 Dec 2026): inspections and checks. How often and when next due,
// the status rules, setting a check up (admins and H&S leads), logging it (any staff, with photos), a
// failed check raising an action that stays open until its owner or a lead marks it done, and the due
// list and overview counting it. Own test data ("ZZ HC"), removed at the end.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==";

export default () => run("hs-checks", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const D = s => new Date(`${s}T12:00:00Z`);
  const ymd = d => d.toISOString().slice(0, 10);

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(ymd(addInterval(D("2099-01-31"), 1, "month")) === "2099-02-28" && ymd(addInterval(D("2099-03-15"), 6, "month")) === "2099-09-15", "months keep the day where they can (31 Jan + 1 month = 28 Feb)");
  ok(ymd(addInterval(D("2099-03-15"), 2, "week")) === "2099-03-29" && ymd(addInterval(D("2099-03-15"), 1, "year")) === "2100-03-15" && ymd(addInterval(D("2099-03-15"), 1, "day")) === "2099-03-16", "weeks, years and days");
  ok(intervalLabel(1, "week") === "Weekly" && intervalLabel(6, "month") === "6-monthly" && intervalLabel(2, "week") === "Every 2 weeks", "how often, in words");
  const now = D("2099-03-10");
  ok(checkStatus({ firstDue: D("2099-03-20"), unit: "month" }, null, now).status === "first", "never done and not due yet: First one");
  ok(checkStatus({ firstDue: D("2099-03-15"), unit: "month" }, null, now).status === "due", "a monthly check is Due within a week");
  ok(checkStatus({ firstDue: D("2099-03-12"), unit: "week" }, { passed: true, nextDue: D("2099-03-12"), actionDoneAt: null }, now).status === "ok" && checkStatus({ firstDue: D("2099-03-11"), unit: "week" }, { passed: true, nextDue: D("2099-03-11"), actionDoneAt: null }, now).status === "due", "a weekly one is Due the day before");
  ok(checkStatus({ firstDue: D("2099-03-01"), unit: "month" }, { passed: true, nextDue: D("2099-03-09"), actionDoneAt: null }, now).status === "overdue", "past its date: Overdue");
  ok(checkStatus({ firstDue: D("2099-03-01"), unit: "month" }, { passed: false, nextDue: D("2099-04-09"), actionDoneAt: null }, now).status === "failed" && checkStatus({ firstDue: D("2099-03-01"), unit: "month" }, { passed: false, nextDue: D("2099-04-09"), actionDoneAt: D("2099-03-09") }, now).status === "ok", "failed until its action is done");
  ok(occurrences(D("2099-03-02"), 1, "week", D("2099-03-01"), D("2099-03-31")).length === 5, "the calendar repeats a weekly check through the month");
  ok("error" in readCheckInput({ name: "X", every: 0, unit: "week", firstDue: "2099-01-01" }) && "error" in readCheckInput({ name: "X", every: 1, unit: "fortnight", firstDue: "2099-01-01" }) && !("error" in readCheckInput({ name: "X", every: 1, unit: "week", firstDue: "2099-01-01", items: [" a ", ""] })), "set-up needs a name, a whole number and a real unit");
  ok("error" in readAnswers(["Doors"], { answers: [] }) && readAnswers(["Doors", "Locks"], { answers: [{ item: "Doors", ok: true }, { item: "Locks", ok: false, note: "bent" }] }).passed === false && readAnswers([], { passed: true }).passed === true, "every line answered; one fail fails the check");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const sto = await db.hsCompany.findUnique({ where: { code: "STO" } });
  try {
    const a = await login(admin.email), m = await login(member.email);
    ok((await db.hsCheck.count({ where: { name: { in: ["Fire alarm test", "First aid kits", "Yard and containers"] }, companyId: sto.id } })) >= 3, "the Cockshute checks from the plan are set up");

    const body = { companyId: sto.id, name: "ZZ HC Walk-round", place: "ZZ yard", every: 1, unit: "month", doneBy: "Storage team", ownerId: member.id, firstDue: "2099-01-05", items: ["Ground firm", "Locks working"] };
    ok((await send(m, "/api/hs/checks", "POST", body)).status === 403, "a member who isn't an H&S lead can't set a check up");
    ok((await send(a, "/api/hs/checks", "POST", { ...body, unit: "fortnight" })).status === 400, "a made-up unit is turned away");
    let r = await send(a, "/api/hs/checks", "POST", body);
    const id = (await json(r)).id;
    ok(r.status === 201, "an admin sets one up");

    let list = await json(await m("/api/hs/checks"));
    let line = list.lines.find(l => l.key === `site${id}`);
    ok(line && line.status === "first" && line.due.startsWith("2099-01-05") && line.often === "Monthly", "every staff member sees it on the due list, with its next date");
    ok(list.lines.every(l => l.status === "failed" || l.due), "every check on the list has a next date (bar failed ones)");

    // Logging: any staff
    ok((await send(m, `/api/hs/checks/${id}/log`, "POST", { answers: [{ item: "Ground firm", ok: true }] })).status === 400, "every line has to be answered");
    r = await send(m, `/api/hs/checks/${id}/log`, "POST", { doneOn: "2099-12-31", answers: [{ item: "Ground firm", ok: true }, { item: "Locks working", ok: true }] });
    ok(r.status === 400, "not in the future");
    r = await send(m, `/api/hs/checks/${id}/log`, "POST", { answers: [{ item: "Ground firm", ok: true }, { item: "Locks working", ok: true }], notes: "ZZ all good", photos: [{ name: "zz.png", dataUrl: PNG }] });
    const first = await json(r);
    ok(r.status === 201 && first.passed === true, "a member logs it, with a photo");
    const today = new Date();
    const want = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, Math.min(today.getUTCDate(), 28)));
    ok(first.nextDue.slice(0, 7) === want.toISOString().slice(0, 7), "next due a month after it was done");
    let d = await json(await m(`/api/hs/checks/${id}`));
    const photo = d.records[0].photos[0];
    ok(photo && (await m(`/api/hs/check-photos/${photo.id}`)).status === 200, "its photo can be seen");

    // A failed check needs an action
    r = await send(m, `/api/hs/checks/${id}/log`, "POST", { answers: [{ item: "Ground firm", ok: true }, { item: "Locks working", ok: false, note: "ZZ padlock seized" }] });
    ok(r.status === 400 && (await json(r)).error.includes("what needs doing"), "a fail with no action is turned away");
    r = await send(a, `/api/hs/checks/${id}/log`, "POST", { answers: [{ item: "Ground firm", ok: true }, { item: "Locks working", ok: false, note: "ZZ padlock seized" }], actionText: "ZZ HC replace padlock", actionDue: "2099-01-01" });
    const failed = await json(r);
    ok(r.status === 201 && failed.passed === false, "a fail with what, by when (the owner defaults to who the check is down to)");
    const note = await db.notification.findFirst({ where: { userId: member.id, kind: "hs_check", title: "Failed check: ZZ HC Walk-round" } });
    ok(!!note, "whoever it's down to is told");
    list = await json(await m("/api/hs/checks"));
    line = list.lines.find(l => l.key === `site${id}`);
    const act = list.actions.find(x => x.checkId === id);
    ok(line.status === "failed" && act?.text === "ZZ HC replace padlock" && act.ownerId === member.id, "the check shows Failed, and the action is listed");
    const ov = await json(await m(`/api/hs/overview?company=STO`));
    ok(ov.byCompany?.STO?.checks?.failed >= 1 && ov.needs?.some(n => n.what === "Your action: ZZ HC Walk-round failed"), "the overview counts it, and it's in Needs you for its owner");

    // Closing the action: the owner or a lead, not anyone
    const rec = await db.hsCheckRecord.findUnique({ where: { id: failed.id } });
    await db.hsCheckRecord.update({ where: { id: rec.id }, data: { actionOwnerId: admin.id } });
    ok((await send(m, `/api/hs/checks/records/${rec.id}`, "PATCH", {})).status === 403, "someone else (not a lead) can't mark it done");
    await db.hsCheckRecord.update({ where: { id: rec.id }, data: { actionOwnerId: member.id } });
    ok((await send(m, `/api/hs/checks/records/${rec.id}`, "PATCH", { note: "ZZ new padlock" })).status === 200, "its owner marks it done");
    list = await json(await m("/api/hs/checks"));
    ok(list.lines.find(l => l.key === `site${id}`).status !== "failed" && !list.actions.some(x => x.checkId === id), "then it's no longer failed");

    // Overdue shows on the overview
    await db.hsCheckRecord.updateMany({ where: { checkId: id }, data: { nextDue: new Date(Date.now() - 3 * 86_400_000) } });
    const ov2 = await json(await m(`/api/hs/overview?company=STO`));
    ok(ov2.byCompany.STO.checks.overdue >= 1, "an overdue check shows on the overview");

    // Changing and archiving: editors only
    ok((await send(m, `/api/hs/checks/${id}`, "PATCH", { archived: true })).status === 403, "a member can't archive it");
    ok((await send(a, `/api/hs/checks/${id}`, "PATCH", { ...body, name: "ZZ HC Yard walk", items: [] })).status === 200, "an admin changes it");
    ok((await send(a, `/api/hs/checks/${id}`, "PATCH", { archived: true })).status === 200 && !(await json(await m("/api/hs/checks"))).lines.some(l => l.key === `site${id}`), "archived, it's off the due list");
    ok((await send(m, `/api/hs/checks/${id}/log`, "POST", { passed: true })).status === 409, "and can't be logged");
  } finally {
    await db.hsCheck.deleteMany({ where: { name: { startsWith: "ZZ HC" } } }).catch(() => {});
    await db.notification.deleteMany({ where: { kind: "hs_check", title: { startsWith: "Failed check: ZZ HC" } } }).catch(() => {});
  }
});
