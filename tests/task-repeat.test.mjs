import { run } from "./lib.mjs";
import { nextDue, cleanRepeat } from "../lib/taskRepeatCore.ts";

// Repeating tasks (14 Dec 2026): ticking one done adds the next, once
export default () => run("task-repeat", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member] = users;
  const d = s => new Date(`${s}T09:00:00.000Z`);
  const iso = x => x.toISOString().slice(0, 10);
  const today = d("2026-12-14");
  ok(iso(nextDue(d("2026-12-14"), "week", today)) === "2026-12-21" && iso(nextDue(d("2026-12-14"), "fortnight", today)) === "2026-12-28", "a week and a fortnight on");
  ok(iso(nextDue(d("2026-01-31"), "month", d("2026-01-31"))) === "2026-02-28" && iso(nextDue(d("2026-11-30"), "quarter", d("2026-11-30"))) === "2027-02-28", "months keep the day, or the month's last day");
  ok(iso(nextDue(d("2026-12-14"), "year", today)) === "2027-12-14", "a year on");
  ok(iso(nextDue(d("2026-10-05"), "month", today)) === "2027-01-05" && iso(nextDue(d("2026-12-01"), "week", today)) === "2026-12-15", "ticked off late: the next one isn't already overdue");
  ok(iso(nextDue(null, "week", today)) === "2026-12-21", "no due date: a step on from today");
  ok(cleanRepeat("month") === "month" && cleanRepeat("daily") === null && cleanRepeat("") === null, "only the known repeats are kept");

  const made = [];
  try {
    const m = await login(member.email);
    const r = await m("/api/tasks", { method: "POST", body: JSON.stringify({ title: "ZZ Monthly fire check", dueDate: "2027-01-10", assigneeUserId: member.id, repeat: "month" }) });
    const t = await r.json(); made.push(t.id);
    ok(r.ok && t.repeat === "month", "a task can be set to repeat every month");
    const put = body => m(`/api/tasks/${t.id}`, { method: "PUT", body: JSON.stringify({ title: t.title, priority: "medium", dueDate: t.dueDate, assigneeUserId: member.id, ...body }) });
    await put({ status: "done" });
    let rows = await db.task.findMany({ where: { title: "ZZ Monthly fire check" }, orderBy: { id: "asc" } });
    rows.forEach(x => made.includes(x.id) || made.push(x.id));
    const next = rows.find(x => x.id !== t.id);
    ok(rows.length === 2 && next && next.status === "todo" && iso(next.dueDate) === "2027-02-10" && next.repeat === "month" && next.assigneeUserId === member.id, "ticking it done adds the next one, a month on, to the same person");
    ok(rows.find(x => x.id === t.id).repeatedId === next?.id, "…and remembers it");
    await put({ status: "todo" }); await put({ status: "done" });
    ok((await db.task.count({ where: { title: "ZZ Monthly fire check" } })) === 2, "undoing and ticking again doesn't add another");
    await m(`/api/tasks/${next.id}`, { method: "PUT", body: JSON.stringify({ title: next.title, priority: "medium", dueDate: next.dueDate, assigneeUserId: member.id, repeat: "" }) });
    ok((await db.task.findUnique({ where: { id: next.id } })).repeat === null, "it can be set to stop repeating");
    await m(`/api/tasks/${next.id}`, { method: "PUT", body: JSON.stringify({ title: next.title, priority: "medium", dueDate: next.dueDate, assigneeUserId: member.id, status: "done" }) });
    ok((await db.task.count({ where: { title: "ZZ Monthly fire check" } })) === 2, "a stopped one doesn't repeat");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally { await db.task.deleteMany({ where: { OR: [{ id: { in: made } }, { title: "ZZ Monthly fire check" }] } }).catch(() => {}); }
});
