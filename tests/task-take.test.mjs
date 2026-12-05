import { run } from "./lib.mjs";

// Unassigned tasks (roadmap idea, 1 Dec 2026): a task nobody has been given yet shows on the production's
// Tasks tab for everyone who can open the production, and anyone there can take it.
export default () => run("task-take", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const made = { prods: [] };
  try {
    const p = await db.production.create({ data: { name: "Take test show", type: "Play" } });
    const other = await db.production.create({ data: { name: "Take test other show", type: "Play" } });
    made.prods.push(p.id, other.id);
    await db.productionTeam.create({ data: { productionId: p.id, userId: member.id } });
    await db.productionTeam.create({ data: { productionId: p.id, userId: freelancer.id } });
    const a = await login(admin.email), m = await login(member.email), f = await login(freelancer.email);
    const mk = data => db.task.create({ data: { title: "Take test", productionId: p.id, createdByUserId: admin.id, ...data } });
    const free = await mk({ title: "Take test free" });
    const named = await mk({ title: "Take test named", assigneeName: "Outside crew" });
    const someone = await mk({ title: "Take test given", assigneeUserId: admin.id });
    const elsewhere = await db.task.create({ data: { title: "Take test elsewhere", productionId: other.id, createdByUserId: admin.id } });

    const list = async who => { const r = await who(`/api/tasks?productionId=${p.id}`); const d = await r.json(); return Array.isArray(d) ? d.map(t => t.id) : []; };
    let ids = await list(m);
    ok(ids.includes(free.id), "a teammate sees a task nobody has been given yet");
    ok(!ids.includes(someone.id) && !ids.includes(named.id), "…but not tasks given to someone else (a person or a typed name)");
    ok(!(await list(m)).includes(elsewhere.id) && !(await (await m(`/api/tasks?productionId=${other.id}`)).json().then(d => Array.isArray(d) ? d.map(t => t.id) : [])).includes(elsewhere.id), "unassigned tasks on a production they're not on stay hidden");
    const mine = await (await m("/api/tasks?myTasks=1")).json();
    ok(Array.isArray(mine) && !mine.some(t => t.id === free.id), "My tasks isn't filled with everyone's unassigned tasks");

    let r = await m(`/api/tasks/${free.id}/take`, { method: "POST" });
    ok(r.ok && (await db.task.findUnique({ where: { id: free.id } })).assigneeUserId === member.id, "Take it gives the task to whoever pressed it");
    r = await a(`/api/tasks/${free.id}/take`, { method: "POST" });
    ok(r.status === 409 && (await db.task.findUnique({ where: { id: free.id } })).assigneeUserId === member.id, "once taken, nobody else can take it");
    ok((await f(`/api/tasks/${free.id}/take`, { method: "POST" })).status === 403, "freelancers can't take the team's tasks (round 4)");
    ok((await m(`/api/tasks/${named.id}/take`, { method: "POST" })).status === 409, "a task given to a typed name can't be taken");
    ok((await m(`/api/tasks/${elsewhere.id}/take`, { method: "POST" })).status === 403, "a task on someone else's production can't be taken");
    const c = await login(client.email);
    ok((await c(`/api/tasks/${elsewhere.id}/take`, { method: "POST" })).status === 403, "clients off the team can't take tasks");
    ok((await a(`/api/tasks?productionId=${p.id}`)).ok, "admins still see the whole list");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.prods.length) {
      await db.task.deleteMany({ where: { productionId: { in: made.prods } } }).catch(() => {});
      await db.productionTeam.deleteMany({ where: { productionId: { in: made.prods } } }).catch(() => {});
      await db.production.deleteMany({ where: { id: { in: made.prods } } }).catch(() => {});
    }
  }
});
