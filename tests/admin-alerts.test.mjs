import { run } from "./lib.mjs";
import { NOTIFY_KINDS } from "../lib/notifyKinds.ts";

// Admins are told when someone raises a help desk ticket or adds to the roadmap (8 Dec 2026), with
// Teams on by default. Own test data, removed at the end. No Teams or email is sent from tests.
export default () => run("admin-alerts", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const k = key => NOTIFY_KINDS.find(x => x.key === key);
  ok(k("ticket_new")?.teams === true && k("idea_new")?.teams === true, "both alerts come by Teams unless changed");

  const [, , member, admin] = users;
  await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "roadmap"], allProductions: false }) } }); // the roadmap needs its module to add to
  const m = await login(member.email), a = await login(admin.email);
  const tag = Date.now().toString(36);
  const made = { tickets: [], items: [] };
  try {
    let r = await m("/api/help-tickets", { method: "POST", body: JSON.stringify({ title: `ZZ Alert ticket ${tag}`, description: "The save button does nothing", priority: "high" }) });
    const t = await r.json();
    made.tickets.push(t.id);
    const tn = await db.notification.findFirst({ where: { userId: admin.id, kind: "ticket_new", title: { contains: `ZZ Alert ticket ${tag}` } } });
    ok(r.ok && tn && tn.title.includes(`#${t.id}`) && tn.link === "/helpdesk" && tn.body.includes("high priority"), "a new help desk ticket tells the admins, with its number and priority");
    ok((await db.notification.count({ where: { userId: member.id, kind: "ticket_new", title: { contains: tag } } })) === 0, "the person who raised it isn't told");

    r = await m("/api/roadmap", { method: "POST", body: JSON.stringify({ title: `ZZ Alert idea ${tag}`, body: "Dark mode for the crew app" }) });
    const i = await r.json();
    made.items.push(i.id);
    const inn = await db.notification.findFirst({ where: { userId: admin.id, kind: "idea_new", title: { contains: `ZZ Alert idea ${tag}` } } });
    ok(r.status === 201 && inn && inn.link === "/roadmap" && inn.body === "Dark mode for the crew app", "a new roadmap idea tells the admins");

    r = await a("/api/roadmap", { method: "POST", body: JSON.stringify({ title: `ZZ Alert own ${tag}` }) });
    made.items.push((await r.json()).id);
    ok((await db.notification.count({ where: { userId: admin.id, title: { contains: `ZZ Alert own ${tag}` } } })) === 0, "an admin isn't told about their own");
  } finally {
    await db.notification.deleteMany({ where: { title: { contains: `ZZ Alert` } } }).catch(() => {});
    await db.helpTicket.deleteMany({ where: { id: { in: made.tickets.filter(Boolean) } } }).catch(() => {});
    await db.roadmapItem.deleteMany({ where: { id: { in: made.items.filter(Boolean) } } }).catch(() => {});
  }
});
