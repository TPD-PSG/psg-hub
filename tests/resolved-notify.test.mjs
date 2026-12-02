import { run } from "./lib.mjs";

// 2 Dec 2026: whoever raised a help desk ticket hears when it's moved to resolved, and whoever
// raised a roadmap idea hears when it's moved to done (not when they did it themselves).
export default () => run("resolved-notify", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const TAG = "Resolved notify test";
  const made = { tickets: [], ideas: [] };
  const sent = (userId, kind) => db.notification.findMany({ where: { userId, kind } });
  try {
    const m = await login(member.email), c = await login(client.email), a = await login(admin.email);
    const raise = async (who, title) => { const t = await (await who("/api/help-tickets", { method: "POST", body: JSON.stringify({ title }) })).json(); made.tickets.push(t.id); return t; };
    const status = (id, s) => a(`/api/help-tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: s }) });

    const t = await raise(m, `${TAG} member`);
    await status(t.id, "in_progress");
    ok(!(await sent(member.id, "ticket_resolved")).length, "moving a ticket to in progress doesn't notify");
    const r = await status(t.id, "resolved");
    const body = await r.json();
    let n = await sent(member.id, "ticket_resolved");
    ok(r.ok && n.length === 1 && n[0].title === `Your help desk ticket #${t.id} is resolved` && n[0].body === `${TAG} member` && n[0].link === "/helpdesk", "whoever raised it is told when it's resolved");
    ok(body.createdByUser && body.createdByUser.role === undefined, "…and the reply doesn't show their role");
    await status(t.id, "resolved");
    ok((await sent(member.id, "ticket_resolved")).length === 1, "saving it as resolved again doesn't repeat it");
    await status(t.id, "open"); await status(t.id, "resolved");
    ok((await sent(member.id, "ticket_resolved")).length === 2, "reopened and resolved again: told again");
    const ct = await raise(c, `${TAG} client`);
    await status(ct.id, "resolved");
    ok((await sent(client.id, "ticket_resolved_client")).length === 1, "a client or designer who raised one is told too");
    const own = await raise(a, `${TAG} admin`);
    await status(own.id, "resolved");
    ok(!(await db.notification.count({ where: { userId: admin.id, body: `${TAG} admin` } })), "an admin resolving their own ticket isn't told");

    const idea = await db.roadmapItem.create({ data: { title: `${TAG} idea`, createdByUserId: member.id } });
    made.ideas.push(idea.id);
    const put = (who, s) => who(`/api/roadmap/${idea.id}`, { method: "PUT", body: JSON.stringify({ status: s }) });
    await put(a, "planned");
    ok(!(await sent(member.id, "idea_done")).length, "an idea moved to planned doesn't notify");
    await put(a, "done");
    n = await sent(member.id, "idea_done");
    ok(n.length === 1 && n[0].body === `${TAG} idea` && n[0].link === "/roadmap", "whoever raised an idea is told when it's done");
    await put(a, "done");
    ok((await sent(member.id, "idea_done")).length === 1, "…once");
    const mine = await db.roadmapItem.create({ data: { title: `${TAG} own idea`, createdByUserId: admin.id } });
    made.ideas.push(mine.id);
    await a(`/api/roadmap/${mine.id}`, { method: "PUT", body: JSON.stringify({ status: "done" }) });
    ok(!(await db.notification.count({ where: { userId: admin.id, kind: "idea_done" } })), "nobody is told about their own idea");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    await db.helpTicket.deleteMany({ where: { id: { in: made.tickets.filter(Boolean) } } }).catch(() => {});
    await db.roadmapItem.deleteMany({ where: { id: { in: made.ideas } } }).catch(() => {});
  }
});
