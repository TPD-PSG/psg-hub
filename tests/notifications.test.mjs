import { run } from "./lib.mjs";
import { NOTIFY_KINDS } from "../lib/notifyKinds.ts";

// My notifications (2 Dec 2026): everything you've been sent, your own settings for each kind (in the
// Hub, email, WhatsApp), and the Hub's defaults, where a changed default only applies to people
// added afterwards. Email and WhatsApp aren't set up locally, so only the Hub side is checked.
export default () => run("notifications", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const json = r => r.json();
  const made = { tasks: [], fresh: null, defaults: undefined, prefsBefore: null };
  const TITLE = "Notifications page test task";
  try {
    made.defaults = await db.setting.findUnique({ where: { key: "notify_defaults" } });
    made.prefsBefore = new Set((await db.notificationPref.findMany({ select: { userId: true, kind: true } })).map(p => `${p.userId}|${p.kind}`));
    const m = await login(member.email), a = await login(admin.email), c = await login(client.email);
    const S = "/api/notifications/settings";
    const put = (who, body) => who(S, { method: "PUT", body: JSON.stringify(body) });
    const assign = async (userId, title = TITLE) => { const r = await json(await a("/api/tasks", { method: "POST", body: JSON.stringify({ title, assigneeUserId: userId }) })); made.tasks.push(r.id); return r; };
    const latest = userId => db.notification.findFirst({ where: { userId, body: TITLE }, orderBy: { id: "desc" } });

    // ── Settings ─────────────────────────────────────────────────────────────
    let s = await json(await m(S));
    const staff = new Set(NOTIFY_KINDS.filter(k => k.audience === "staff").map(k => k.key));
    ok(s.kinds.length > 0 && s.kinds.every(k => staff.has(k.key)), "staff see the staff notifications to choose from");
    // The test member has Productions only: nothing from Finance or the Fun Corner
    ok(s.kinds.some(k => k.key === "key_date") && !s.kinds.some(k => ["invoice_due", "fun_roundup"].includes(k.key)), "…only for the modules they can open");
    const ta = s.kinds.find(k => k.key === "task_assigned");
    ok(ta.hub && !ta.email && !ta.whatsapp && !ta.chosen, "today's defaults: in the Hub, no email, no WhatsApp");
    const as = await json(await a(S));
    ok(as.kinds.find(k => k.key === "build_confirmed").email && s.kinds.find(k => k.key === "incident_reported").locked, "…build confirmed is emailed as before, and incidents are locked on in the Hub");
    const cs = await json(await c(S));
    const clientKinds = new Set(NOTIFY_KINDS.filter(k => k.audience === "client").map(k => k.key));
    ok(cs.kinds.length > 0 && cs.kinds.every(k => clientKinds.has(k.key)) && cs.kinds.some(k => k.key === "ticket_resolved_client"), "clients and designers see only theirs");
    ok((await put(c, { kind: "task_assigned", hub: false, email: false, whatsapp: false })).status === 400, "…and can't set staff ones");
    ok((await put(m, { kind: "made_up", hub: true, email: false, whatsapp: false })).status === 400 && (await put(m, { kind: "task_assigned", hub: "yes" })).status === 400, "unknown notifications and odd values are refused");
    ok([401, 302, 307].includes((await anon(S)).status), "signed out, no settings");

    // In the Hub on: it shows
    await assign(member.id);
    let n = await latest(member.id);
    ok(n && !n.hidden && n.kind === "task_assigned", "a task assigned shows in the Hub, marked with its kind");
    // In the Hub off: kept, hidden
    s = await json(await put(m, { kind: "task_assigned", hub: false, email: false, whatsapp: false }));
    ok(s.kinds.find(k => k.key === "task_assigned").hub === false && s.kinds.find(k => k.key === "task_assigned").chosen, "they turn task notifications off in the Hub");
    await assign(member.id);
    n = await latest(member.id);
    const bell = await json(await m("/api/notifications"));
    ok(n?.hidden && n.read && !bell.some(x => x.id === n.id), "the next one is kept (so reminders aren't repeated) but doesn't show in the bell");
    s = await json(await put(m, { kind: "incident_reported", hub: false, email: false, whatsapp: false }));
    ok(s.kinds.find(k => k.key === "incident_reported").hub === true, "a locked notification stays on in the Hub");

    // ── All notifications ────────────────────────────────────────────────────
    await put(m, { kind: "task_assigned", hub: true, email: false, whatsapp: false });
    await assign(member.id);
    let p = await json(await m("/api/notifications?page=1"));
    ok(Array.isArray(p.items) && p.items[0]?.body === TITLE && !p.items.some(x => x.hidden), "My notifications lists them, newest first, without hidden ones");
    p = await json(await m(`/api/notifications?page=1&area=${encodeURIComponent("Tasks & meetings")}&q=${encodeURIComponent("page test")}`));
    ok(p.items.length >= 1 && p.items.every(x => x.kind === "task_assigned"), "…filtered by area and search");
    p = await json(await m(`/api/notifications?page=1&area=Health%20%26%20safety&q=${encodeURIComponent("page test")}`));
    ok(p.items.length === 0, "…another area shows none of them");
    const mine = p.items[0] ?? (await json(await m("/api/notifications?page=1&unread=1"))).items[0];
    ok(mine && !mine.read, "…and unread only");
    const theirs = await db.notification.create({ data: { userId: admin.id, title: TITLE, body: TITLE } });
    ok((await m(`/api/notifications/${theirs.id}/read`, { method: "PUT" })).status === 404 && !(await db.notification.findUnique({ where: { id: theirs.id } })).read, "nobody can mark someone else's notification read");
    const html = (await (await m("/notifications", { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(html.includes("My notifications") && html.includes(TITLE), "the page shows them");

    // ── Defaults: a change only affects people added afterwards ──────────────
    const D = "/api/admin/notification-defaults";
    ok((await m(D)).status === 403, "only admins set the defaults");
    let d = await json(await a(D));
    ok(d.kinds.length === NOTIFY_KINDS.length && d.kinds.find(k => k.key === "task_assigned").hub, "admins see every notification's default");
    ok((await a(D, { method: "PUT", body: JSON.stringify({ defaults: { made_up: { hub: false } } }) })).status === 400, "unknown notifications are refused");
    const adminHadRow = await db.notificationPref.count({ where: { userId: admin.id, kind: "task_assigned" } });
    d = await json(await a(D, { method: "PUT", body: JSON.stringify({ defaults: { task_assigned: { hub: false, email: true } } }) }));
    ok(d.kinds.find(k => k.key === "task_assigned").hub === false && d.kept.includes("task_assigned"), "an admin changes the default for task notifications");
    const kept = await db.notificationPref.findUnique({ where: { userId_kind: { userId: admin.id, kind: "task_assigned" } } });
    ok(!adminHadRow && kept?.hub === true && kept.email === false, "someone already in the Hub who'd never chosen keeps what they had");
    ok((await db.notificationPref.findUnique({ where: { userId_kind: { userId: member.id, kind: "task_assigned" } } })).hub === true, "…and someone who had chosen keeps their choice");
    ok(!(await db.notificationPref.findFirst({ where: { userId: client.id, kind: "task_assigned" } })), "…clients aren't given staff ones");
    made.fresh = await db.user.create({ data: { name: "Fresh Starter", email: "notify.fresh@example.test", role: "member", passwordHash: "x" } });
    await assign(admin.id); await assign(made.fresh.id);
    ok(!(await latest(admin.id)).hidden, "existing people still get it in the Hub");
    ok((await latest(made.fresh.id))?.hidden === true, "someone added after the change gets the new default");
    await a(D, { method: "PUT", body: JSON.stringify({ defaults: { incident_reported: { locked: false } } }) });
    ok((await json(await a(D))).kinds.find(k => k.key === "incident_reported").locked === false, "admins can unlock a notification");

    // ── Only what they can open (2 Dec 2026): someone kept out of the workshop space ──
    made.co = await db.entity.create({ data: { name: "Notify access test co" } });
    made.ws = await db.entity.create({ data: { name: "Notify access test workshop", slug: "notify-access-test", hasSpace: true, spaceKind: "workshop" } });
    const pwFrom = (await db.user.findUnique({ where: { id: member.id }, select: { passwordHash: true } })).passwordHash;
    const limited = ids => JSON.stringify({ modules: ["productions", "tasks"], allProductions: false, entityIds: ids });
    made.tom = await db.user.create({ data: { name: "Limited Tom", email: "notify.tom@example.test", role: "member", passwordHash: pwFrom, permissions: limited([made.co.id]) } });
    const t = await login(made.tom.email);
    let ts = await json(await t(S));
    const keys = new Set(ts.kinds.map(k => k.key));
    ok(!ts.kinds.some(k => k.area === "TWS builds") && !keys.has("equipment_failed"), "someone without the workshop space doesn't see its notifications");
    ok(keys.has("task_assigned") && keys.has("incident_reported") && keys.has("key_date"), "…but still sees their own, safety and production ones");
    ok(!keys.has("rental_request") && !keys.has("invoice_due"), "…and nothing from Rentals or Finance");
    ok((await put(t, { kind: "piece_problem", hub: true, email: true, whatsapp: false })).status === 400, "…and can't set one");
    await db.user.update({ where: { id: made.tom.id }, data: { permissions: limited([made.co.id, made.ws.id]) } });
    ts = await json(await t(S));
    ok(ts.kinds.some(k => k.key === "piece_problem") && ts.kinds.some(k => k.key === "equipment_failed"), "given the workshop in Admin → Users, they appear straight away");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.tasks.length) await db.task.deleteMany({ where: { id: { in: made.tasks.filter(Boolean) } } }).catch(() => {});
    await db.notification.deleteMany({ where: { body: TITLE } }).catch(() => {});
    if (made.fresh) await db.user.delete({ where: { id: made.fresh.id } }).catch(() => {});
    if (made.tom) { await db.notificationPref.deleteMany({ where: { userId: made.tom.id } }).catch(() => {}); await db.notification.deleteMany({ where: { userId: made.tom.id } }).catch(() => {}); await db.user.delete({ where: { id: made.tom.id } }).catch(() => {}); }
    for (const e of [made.ws, made.co]) if (e) await db.entity.delete({ where: { id: e.id } }).catch(() => {});
    if (made.prefsBefore) {
      const now = await db.notificationPref.findMany({ select: { userId: true, kind: true } });
      for (const r of now.filter(r => !made.prefsBefore.has(`${r.userId}|${r.kind}`))) await db.notificationPref.delete({ where: { userId_kind: r } }).catch(() => {});
    }
    if (made.defaults !== undefined) {
      await db.setting.deleteMany({ where: { key: "notify_defaults" } }).catch(() => {});
      if (made.defaults) await db.setting.create({ data: made.defaults }).catch(() => {});
    }
  }
});
