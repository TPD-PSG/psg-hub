import { run } from "./lib.mjs";
import { replyState, responseStats, fmtHours, replyDueAt } from "../lib/helpdeskCore.ts";

// Help desk statuses and response times (14 Dec 2026)
export default () => run("helpdesk-response", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const h = n => new Date(Date.UTC(2026, 11, 14, 9) + n * 3600e3);
  const now = h(0);
  ok(replyDueAt(h(-1), "urgent").getTime() === h(3).getTime(), "an urgent ticket should be picked up within 4 hours");
  ok(replyState({ createdAt: h(-5), priority: "urgent", firstResponseAt: null, status: "open" }, now) === "late", "past the target with no reply: overdue");
  ok(replyState({ createdAt: h(-40), priority: "medium", firstResponseAt: null, status: "open" }, now) === "soon", "close to the target: due soon");
  ok(replyState({ createdAt: h(-5), priority: "urgent", firstResponseAt: h(-4), status: "in_progress" }, now) === "answered", "picked up: no warning");
  const st = responseStats([
    { createdAt: h(-10), priority: "urgent", firstResponseAt: h(-8), resolvedAt: h(-2) },
    { createdAt: h(-50), priority: "urgent", firstResponseAt: h(-40), resolvedAt: null },
    { createdAt: h(-24 * 200), priority: "low", firstResponseAt: h(-24 * 199), resolvedAt: h(-24 * 199) },
  ], now);
  ok(st.raised === 2 && st.onTimePct === 50 && st.medianReplyHours === 6 && st.medianResolveHours === 8, "last 90 days only: typical reply, share on time, time to resolve");
  ok(fmtHours(0.25) === "15 min" && fmtHours(6) === "6 h" && fmtHours(72) === "3 days", "times read plainly");

  let id;
  try {
    const a = await login(admin.email), m = await login(member.email);
    const r = await m("/api/help-tickets", { method: "POST", body: JSON.stringify({ title: "ZZ Helpdesk response test", priority: "nonsense" }) });
    const t = await r.json(); id = t.id;
    ok(t.priority === "medium" && t.status === "open", "an unknown priority is saved as medium");
    const bad = await a(`/api/help-tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: "deleted" }) });
    ok(bad.status === 400, "an unknown status is refused");
    await a(`/api/help-tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: "waiting" }) });
    let row = await db.helpTicket.findUnique({ where: { id } });
    ok(row.status === "waiting" && row.firstResponseAt, "moving it to Waiting on you counts as the first reply");
    const first = row.firstResponseAt.getTime();
    const told = await db.notification.findFirst({ where: { userId: member.id, title: `Help desk ticket #${id} needs more from you` } });
    ok(!!told, "whoever raised it is told it needs more from them");
    const n = await m(`/api/help-tickets/${id}`, { method: "PATCH", body: JSON.stringify({ note: "ZZ here is the screenshot" }) });
    row = await db.helpTicket.findUnique({ where: { id } });
    ok(n.ok && row.status === "in_progress" && row.description.includes("ZZ here is the screenshot"), "their note is added and it goes back to In progress");
    await a(`/api/help-tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: "resolved" }) });
    row = await db.helpTicket.findUnique({ where: { id } });
    ok(row.firstResponseAt.getTime() === first && row.resolvedAt, "the first reply time stays as it was");
    const other = await login(freelancer.email);
    ok((await other(`/api/help-tickets/${id}`, { method: "PATCH", body: JSON.stringify({ note: "x" }) })).status === 404, "someone else can't add notes to it");
    ok((await m(`/api/help-tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: "closed" }) })).status === 403, "only admins change the status");
    const page = await (await a("/helpdesk")).text();
    ok(page.includes("Waiting on you"), "the board has a Waiting on you column");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (id) { await db.notification.deleteMany({ where: { title: { contains: `#${id} ` } } }).catch(() => {}); await db.helpTicket.delete({ where: { id } }).catch(() => {}); }
  }
});
