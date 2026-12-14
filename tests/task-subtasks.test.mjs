import { run } from "./lib.mjs";

// Sub-tasks (14 Dec 2026): tasks inside a task, each with its own person and due date
export default () => run("task-subtasks", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = Date.now().toString(36).slice(-5);
  try {
    const a = await login(admin.email), m = await login(member.email);
    const post = (who, body) => who("/api/tasks", { method: "POST", body: JSON.stringify(body) });
    const parent = await (await post(a, { title: `ZZ Get-in ${tag}`, dueDate: "2027-01-20", repeat: "month" })).json();
    let r = await post(a, { title: `ZZ Book the van ${tag}`, parentId: parent.id, assigneeUserId: member.id, dueDate: "2027-01-10", repeat: "week" });
    const sub1 = await r.json();
    ok(r.ok && sub1.parentId === parent.id && sub1.repeat === null && sub1.assigneeUserId === member.id, "a sub-task is added to a task, with its own person and date (and repeats with its task)");
    const sub2 = await (await post(a, { title: `ZZ Print the plans ${tag}`, parentId: parent.id })).json();
    ok((await post(a, { title: "ZZ Deeper", parentId: sub1.id })).status === 400, "sub-tasks go one level deep");

    const mine = await (await m("/api/tasks?myTasks=1")).json();
    const seen = mine.find(t => t.id === sub1.id);
    ok(seen && seen.parent?.title === parent.title, "the person given a sub-task sees it in My tasks, with the task it's part of");
    const all = await (await a("/api/tasks?myTasks=1")).json();
    const p = all.find(t => t.id === parent.id);
    ok(p?.subtasks?.length === 2 && p.subtasks[0].title === sub1.title && p.subtasks[0].assigneeUser?.id === member.id, "the task lists its sub-tasks, in order, with who has them");

    // Ticking the task done, finishing the open sub-tasks too
    r = await a(`/api/tasks/${parent.id}`, { method: "PUT", body: JSON.stringify({ title: parent.title, priority: "medium", dueDate: parent.dueDate, status: "done", closeSubtasks: true }) });
    const subs = await db.task.findMany({ where: { parentId: parent.id } });
    ok(r.ok && subs.length === 2 && subs.every(s => s.status === "done" && s.doneAt), "ticking the task done can tick its open sub-tasks done too");
    const next = await db.task.findFirst({ where: { title: parent.title, id: { not: parent.id } }, include: { subtasks: { orderBy: { id: "asc" } } } });
    ok(next && next.subtasks.length === 2 && next.subtasks.every(s => s.status === "todo") && next.subtasks[0].dueDate.toISOString().slice(0, 10) === "2027-02-10", "a repeating task's next one comes with its sub-tasks, open again, dates moved on");

    // Deleting a task takes its sub-tasks with it
    await a(`/api/tasks/${next.id}`, { method: "DELETE" });
    ok((await db.task.count({ where: { parentId: next.id } })) === 0, "deleting a task deletes its sub-tasks");
    await a(`/api/tasks/${sub2.id}`, { method: "DELETE" });
    ok((await db.task.count({ where: { parentId: parent.id } })) === 1, "a sub-task can be removed on its own");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally { await db.task.deleteMany({ where: { title: { contains: tag } } }).catch(() => {}); }
});
