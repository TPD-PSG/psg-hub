import { run } from "./lib.mjs";

// New look stage 4 checks (build brief): a director, a PM and an office user each see their own
// panels; Needs you disappears when nothing needs the person; no cash or bank figure appears.
// Plus: admins set Home roles; pinned shortcuts are the Hub's own pages, six at most.
export default () => run("new-look-home", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  let task = null;
  try {
    await db.user.updateMany({ where: { id: { in: [member.id, admin.id] } }, data: { preferences: JSON.stringify({ newLook: true }) } });
    const a = await login(admin.email), m = await login(member.email);
    const home = async who => (await (await who("/?all=1", { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");

    let h = await home(a);
    ok(h.includes("Weighted pipeline") && h.includes("Live shows") && h.includes("Next key date") && h.includes(">Companies<"), "an admin (director by default) sees the director panels and Companies");
    ok(!/\b(cash|bank balance)\b/i.test(h.replace(/<script[\s\S]*?<\/script>/g, "")), "no cash or bank figures on the home");
    // Until a rentals space exists the card says it's coming; after that the space shows in its place
    const rentalsSpace = await db.entity.findFirst({ where: { hasSpace: true, archived: false, spaceKind: "rentals" }, select: { name: true } });
    ok(rentalsSpace ? h.includes(rentalsSpace.name.replace(/&/g, "&amp;")) && !h.includes('aria-label="Rentals and Crew: coming"') : h.includes("Rentals &amp; Crew") && h.includes("Coming"),
      rentalsSpace ? "the rentals space shows in place of the coming card" : "the Rentals & Crew card shows as coming");

    h = await home(m);
    ok(h.includes('aria-label="My productions"') && h.includes('aria-label="My tasks"') && !h.includes("Weighted pipeline"), "a member (PM by default) sees My productions and My tasks, not the director panels");
    ok(!h.includes('aria-label="Needs you"'), "Needs you is hidden when nothing needs them");

    ok((await m(`/api/users/${member.id}/home-role`, { method: "PUT", body: JSON.stringify({ homeRole: "office" }) })).status === 403, "only admins set Home roles");
    ok((await a(`/api/users/${member.id}/home-role`, { method: "PUT", body: JSON.stringify({ homeRole: "boss" }) })).status === 400, "Director, PM or office only");
    await a(`/api/users/${member.id}/home-role`, { method: "PUT", body: JSON.stringify({ homeRole: "office" }) });
    h = await home(m);
    ok(h.includes("Expenses to approve") && h.includes("Invoices to chase") && h.includes("Cockshute issues") && h.includes("H&amp;S reports") && !h.includes('aria-label="My productions"'), "an office user sees the office panel");

    // (the member test user doesn't have the Tasks area, so use the admin)
    task = await db.task.create({ data: { title: "NLH overdue task", assigneeUserId: admin.id, dueDate: new Date(Date.now() - 2 * 86400e3) } });
    h = await home(a);
    ok(h.includes('aria-label="Needs you"') && h.includes("Task overdue: NLH overdue task"), "an overdue task puts Needs you back, linking to the task");
    ok(h.includes("Hide from Needs you: Task overdue: NLH overdue task"), "each line has a hide button");

    // ── Hiding things from Needs you ─────────────────────────────────────────
    const key = `task:${task.id}`, version = `${task.dueDate.toISOString()}:late`;
    ok((await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key: "<script>", version }) })).status === 400, "only real item keys can be hidden");
    ok((await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key, version: "" }) })).status === 400, "…with the version of it that was seen");
    ok((await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key, version }) })).status === 200, "a person hides the overdue task");
    h = await home(a);
    ok(!h.includes("Task overdue: NLH overdue task") && /1 hidden/.test(h) && h.includes("Show them again"), "it's gone from Needs you, with '1 hidden' and a way to show it again");
    ok(!h.includes('aria-label="Needs you"') || h.includes("Hide from Needs you:"), "with nothing left in it, the amber banner goes; only the quiet 'hidden' line stays");
    ok((await db.task.findUnique({ where: { id: task.id } })).status !== "done", "hiding doesn't complete the task");
    await db.task.update({ where: { id: task.id }, data: { dueDate: new Date(Date.now() - 1 * 86400e3) } });
    h = await home(a);
    ok(h.includes("Task overdue: NLH overdue task"), "it comes back by itself when it changes (a new due date)");
    const v2 = `${(await db.task.findUnique({ where: { id: task.id } })).dueDate.toISOString()}:late`;
    await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key, version: v2 }) });
    ok((await a("/api/me/needs", { method: "DELETE" })).status === 200 && (await home(a)).includes("Task overdue: NLH overdue task"), "'Show them again' brings everything back");
    // Hiding several at once keeps them all hidden (each save used to overwrite the others, 3 Dec)
    const many = await Promise.all([1, 2, 3, 4, 5].map(n => db.task.create({ data: { title: `NLH quick ${n}`, assigneeUserId: admin.id, dueDate: new Date(Date.now() - 2 * 86400e3) } })));
    await Promise.all(many.map(t => a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key: `task:${t.id}`, version: `${t.dueDate.toISOString()}:late` }) })));
    h = await home(a);
    ok(many.every(t => !h.includes(`Task overdue: ${t.title}`)), "hiding several quickly keeps every one hidden after a reload");
    await db.task.deleteMany({ where: { id: { in: many.map(t => t.id) } } });
    // Deleting a line (3 Dec): off Home even when it changes, until brought back
    const gone = await db.task.create({ data: { title: "NLH deleted task", assigneeUserId: admin.id, dueDate: new Date(Date.now() - 2 * 86400e3) } });
    h = await home(a);
    ok(h.includes("Delete from Needs you: Task overdue: NLH deleted task") && h.includes("Hide from Needs you: Task overdue: NLH deleted task"), "each line can be hidden or deleted");
    ok((await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key: `task:${gone.id}`, version: "deleted" }) })).status === 400, "'deleted' isn't a version you can hide at");
    ok((await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key: `task:${gone.id}`, delete: true }) })).status === 200, "a person deletes a line");
    await db.task.update({ where: { id: gone.id }, data: { dueDate: new Date(Date.now() - 1 * 86400e3) } });
    h = await home(a);
    ok(!h.includes("Task overdue: NLH deleted task") && /1 deleted/.test(h) && h.includes("Bring back"), "a deleted line stays off when it changes, with '1 deleted' and Bring back");
    ok((await db.task.findUnique({ where: { id: gone.id } })).status !== "done", "deleting the line doesn't touch the task");
    await a("/api/me/needs", { method: "DELETE" });
    ok(!(await home(a)).includes("Task overdue: NLH deleted task"), "'Show them again' leaves deleted ones deleted");
    await a("/api/me/needs?deleted=1", { method: "DELETE" });
    ok((await home(a)).includes("Task overdue: NLH deleted task"), "Bring back shows deleted ones again");
    await db.task.delete({ where: { id: gone.id } });
    // An import problem stays hidden when the next import runs (its version used to be the run's time)
    const attKey = "report-import:attention";
    const oldAtt = await db.setting.findUnique({ where: { key: attKey } });
    const item = { subject: "NLH broken report", receivedAt: "2099-01-01T10:00:00.000Z", reason: "test" };
    await db.setting.upsert({ where: { key: attKey }, update: { value: JSON.stringify({ at: new Date().toISOString(), items: [item] }) }, create: { key: attKey, value: JSON.stringify({ at: new Date().toISOString(), items: [item] }) } });
    try {
      h = await home(a);
      const m1 = h.match(/Show report didn(?:&#x27;|')t import: NLH broken report/);
      const crypto = await import("crypto");
      const ikey = `import:${crypto.createHash("sha1").update(`${item.subject}|${item.receivedAt}`).digest("hex").slice(0, 12)}`;
      await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key: ikey, version: item.receivedAt }) });
      await db.setting.update({ where: { key: attKey }, data: { value: JSON.stringify({ at: new Date(Date.now() + 3600e3).toISOString(), items: [item] }) } });
      h = await home(a);
      ok(!!m1 && !h.includes("NLH broken report"), "a hidden import problem stays hidden when the next import runs");
    } finally {
      if (oldAtt) await db.setting.update({ where: { key: attKey }, data: { value: oldAtt.value } }); else await db.setting.delete({ where: { key: attKey } }).catch(() => {});
    }
    const anonStatus = (await fetch(new URL("/api/me/needs", (await import("./lib.mjs")).BASE), { method: "DELETE", redirect: "manual" })).status;
    ok(anonStatus === 401 || anonStatus === 307, "signed-out people can't (sent to sign in)");
    await a("/api/me/needs", { method: "PUT", body: JSON.stringify({ key, version: v2 }) });
    await db.task.delete({ where: { id: task.id } }); task = null;
    await home(a);
    const left = JSON.parse((await db.user.findUnique({ where: { id: admin.id } })).preferences).needsHidden;
    ok(!left || !(key in left), "once the thing's gone, the hidden note is forgotten too");

    ok((await m("/api/me/pinned", { method: "PUT", body: JSON.stringify({ hrefs: ["https://evil.example/x"] }) })).status === 400, "pins are the Hub's own pages only");
    ok((await m("/api/me/pinned", { method: "PUT", body: JSON.stringify({ hrefs: ["/a", "/b", "/c", "/d", "/e", "/f", "/g"] }) })).status === 400, "six pins at most");
    ok((await m("/api/me/pinned", { method: "PUT", body: JSON.stringify({ hrefs: ["/productions", "/calendar"] }) })).status === 200, "a person can choose their pins");
    const prefs = JSON.parse((await db.user.findUnique({ where: { id: member.id } })).preferences);
    ok(prefs.newLook === true && prefs.pinned.join() === "/productions,/calendar", "pins are kept with their other preferences");
    void free;
  } catch (err) {
    ok(false, `threw: ${err instanceof Error ? err.message : err}`);
  } finally {
    if (task) await db.task.delete({ where: { id: task.id } }).catch(() => {});
    await db.user.updateMany({ where: { id: { in: [member.id, admin.id] } }, data: { preferences: null, homeRole: null } }).catch(() => {});
  }
});
