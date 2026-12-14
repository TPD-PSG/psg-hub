import { run } from "./lib.mjs";
import { overdueSummary } from "../lib/overdueSummaryCore.ts";

// Overdue tasks in the morning (14 Dec 2026): one summary per person, and an Overdue filter on Tasks
export default () => run("overdue-summary", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member] = users;
  const now = new Date("2026-12-14T07:00:00Z");
  const d = s => new Date(`${s}T09:00:00Z`);
  const one = overdueSummary([{ id: 4, title: "ZZ Send the rider", production: "ZZ Show", dueDate: d("2026-12-10") }], now);
  ok(one.title === "Task overdue: ZZ Send the rider" && one.link === "/tasks?highlight=4" && one.body === "ZZ Show · due 10 Dec", "one late task: named, linking to it");
  const many = overdueSummary(Array.from({ length: 10 }, (_, i) => ({ id: i + 1, title: `ZZ Task ${i + 1}`, production: i % 2 ? "ZZ Show" : null, dueDate: d(`2026-12-${String(12 - i).padStart(2, "0")}`) })), now);
  ok(many.title === "10 overdue tasks, the oldest 10 days late" && many.link === "/tasks?filter=overdue", "several: one notice with a count and the oldest");
  const lines = many.body.split("\n");
  ok(lines.length === 9 && lines[0].startsWith("• ZZ Task 10") && lines[8] === "…and 2 more", "oldest first, eight by name, then how many more");
  ok(overdueSummary([{ id: 1, title: "a", production: null, dueDate: d("2026-12-13") }, { id: 2, title: "b", production: null, dueDate: d("2026-12-12") }], now).title === "2 overdue tasks", "no 'days late' until a week");
  let task;
  try {
    task = await db.task.create({ data: { title: "ZZ Overdue filter task", assigneeUserId: member.id, dueDate: new Date(Date.now() - 3 * 86400e3) } });
    const m = await login(member.email);
    const r = await m("/tasks?filter=overdue");
    const html = await r.text();
    ok(r.status === 200 && html.includes("Overdue ("), "Tasks shows an Overdue filter when something is late");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally { if (task) await db.task.delete({ where: { id: task.id } }).catch(() => {}); }
});
