import { run } from "./lib.mjs";

// Tasks from a client's notes (13 Dec 2026): the Hub spots notes that need doing and guesses the date; a
// task goes on My tasks, linked to the client, and can be ticked off on the client's page.
export default () => run("client-tasks", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const was = (await db.user.findUnique({ where: { email: member.email }, select: { permissions: true } })).permissions;
  await db.user.update({ where: { email: member.email }, data: { permissions: JSON.stringify({ modules: ["productions", "bd", "tasks"], allProductions: false }) } });
  const a = await login(admin.email), m = await login(member.email), cl = await login(client.email);
  const json = r => r.json().catch(() => ({}));
  const made = { client: [] };
  try {
    const S = await import("../lib/clientSummaryCore.ts");
    const wed = new Date("2026-12-16T10:00:00Z");
    const g = t => S.guessDue(t, wed);
    ok(g("send the quote by Friday") === "2026-12-18" && g("call back tomorrow") === "2026-12-17" && g("chase today") === "2026-12-16", "Friday, tomorrow and today are read");
    ok(g("follow up next week") === "2026-12-21" && g("in 2 weeks") === "2026-12-30" && g("in 3 days") === "2026-12-19", "next week and in N days or weeks are read");
    ok(g("meet on 12 Jan") === "2027-01-12" && g("due 5/1") === "2027-01-05" && g("by 20th December") === "2026-12-20", "dates like 12 Jan and 5/1 are read (next one coming)");
    ok(g("Wednesday") === "2026-12-23", "today's weekday means next week's");
    ok(g("Lovely chat about the panto") === null && !S.soundsLikeTask("Lovely chat about the panto"), "a plain note isn't a task");
    ok(S.soundsLikeTask("Need to send them the contract") && S.soundsLikeTask("chase the PO"), "send, chase, need to... are");
    ok(S.taskTitleFrom("Send quote\nThey want two options") === "Send quote", "the task's title is the note's first line");

    const tag = Date.now().toString(36).slice(-5);
    const c = await db.client.create({ data: { name: `ZZ Example Tasks ${tag}`, type: "other" } });
    made.client.push(c.id);
    const mem = await db.user.findUnique({ where: { email: member.email }, select: { id: true } });
    const adm = await db.user.findUnique({ where: { email: admin.email }, select: { id: true } });

    // ── A note with a task ──
    let r = await a(`/api/clients/${c.id}/notes`, { method: "POST", body: JSON.stringify({ kind: "call", text: "ZZ Example: send the revised quote by Friday", task: { assigneeUserId: mem.id, dueDate: "2027-01-08" } }) });
    const note = await json(r);
    ok(r.status === 201 && note.task?.title === "ZZ Example: send the revised quote by Friday" && note.task.assigneeUser?.id === mem.id, "a note can make a task for someone else");
    const t1 = await db.task.findUnique({ where: { id: note.task.id } });
    ok(t1.clientId === c.id && t1.clientNoteId === note.id && t1.dueDate?.toISOString().startsWith("2027-01-08") && t1.createdByUserId === adm.id, "the task is linked to the client and the note, with its date");
    ok(!!(await db.notification.findFirst({ where: { userId: mem.id, link: `/clients/${c.id}` } })), "the person it's for is told");
    const mine = await json(await m("/api/tasks?myTasks=1"));
    ok(Array.isArray(mine) && mine.some(t => t.id === t1.id && t.client?.id === c.id), "it's on their My tasks, showing the client");
    r = await a(`/api/clients/${c.id}/notes`, { method: "POST", body: JSON.stringify({ text: "ZZ Example bad task", task: { assigneeUserId: (await db.user.findUnique({ where: { email: client.email } })).id } }) });
    ok(r.status === 201 && !!(await json(r)).taskError, "a task can't go to a client login (the note still saves)");

    // ── A task from an earlier note ──
    const n2 = await json(await m(`/api/clients/${c.id}/notes`, { method: "POST", body: JSON.stringify({ text: "ZZ Example: chase the PO" }) }));
    r = await m(`/api/client-notes/${n2.id}/task`, { method: "POST", body: JSON.stringify({ dueDate: "2027-01-04" }) });
    const t2 = await json(r);
    ok(r.status === 201 && t2.assigneeUser?.id === mem.id && t2.title === "ZZ Example: chase the PO", "a task from an earlier note goes to whoever makes it");
    ok((await cl(`/api/client-notes/${n2.id}/task`, { method: "POST", body: "{}" })).status === 403, "client logins can't");

    // ── The client page ──
    let d = await json(await a(`/api/clients/${c.id}`));
    ok(d.tasks?.length === 2 && d.tasks[0].id === t2.id, "the client page lists open tasks, soonest due first");
    ok(d.activity?.some(e => e.noteId === note.id && e.task === "open"), "the note shows it has a task");
    r = await m(`/api/clients/${c.id}/tasks/${t2.id}`, { method: "PATCH", body: JSON.stringify({ done: true }) });
    ok(r.status === 200 && (await db.task.findUnique({ where: { id: t2.id } })).status === "done", "a task can be ticked done from the client page");
    d = await json(await a(`/api/clients/${c.id}`));
    ok(d.tasks?.length === 1 && d.activity?.some(e => e.noteId === n2.id && e.task === "done"), "and leaves the list, the note showing it's done");
  } catch (e) {
    results.push(`FAIL  client-tasks crashed: ${e.message || String(e).slice(0, 300)}`);
  } finally {
    await db.user.update({ where: { email: member.email }, data: { permissions: was } });
    await db.notification.deleteMany({ where: { link: { in: made.client.map(id => `/clients/${id}`) } } });
    await db.task.deleteMany({ where: { clientId: { in: made.client } } });
    await db.clientNote.deleteMany({ where: { clientId: { in: made.client } } });
    await db.client.deleteMany({ where: { id: { in: made.client } } });
  }
});
