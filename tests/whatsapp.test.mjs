import { run } from "./lib.mjs";
import { createHmac } from "crypto";
import { waNumber, templateParams, ukMonthStart, crewOfferParams, crewButtonPayloads, parseCrewReply, readStopped, signatureOk } from "../lib/whatsappRules.ts";

// WhatsApp notifications, ready to switch on (1 Dec 2026). Nothing is really sent: WhatsApp isn't set
// up locally or in CI, so these check the number rules, the wording, the profile opt-in, the admin
// choices, and that notifications still work with WhatsApp off.
export default () => run("whatsapp", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json();
  const before = { member: null, admin: null, settings: null, task: null };
  try {
    // ── Numbers and wording ──────────────────────────────────────────────────
    ok(waNumber("07700 900123") === "447700900123" && waNumber("+44 7700 900123") === "447700900123" && waNumber("+44 (0)7700-900123") === "447700900123", "UK numbers become +44, however they're written");
    ok(waNumber("0033 6 12 34 56 78") === "33612345678" && waNumber("+1 415 555 0100") === "14155550100", "…and international ones keep their country code");
    ok(waNumber("") === null && waNumber("hello") === null && waNumber("12345") === null && waNumber(null) === null, "anything else isn't a number");
    const [t, b] = templateParams("Build confirmed: The Tempest", "TWS-0042 · opens 3 March", "/spaces/tws/jobs/42", "https://hub.example.test");
    ok(t === "Build confirmed: The Tempest" && b === "TWS-0042 · opens 3 March https://hub.example.test/spaces/tws/jobs/42", "the message has the heading, the details and a link into the Hub");
    const [t2, b2] = templateParams("x".repeat(100), "y".repeat(1000), "/tasks", "https://hub.example.test");
    ok(t2.length === 60 && b2.length <= 300 && b2.endsWith("https://hub.example.test/tasks") && b2.includes("…"), "long text is shortened but the link is always kept");
    ok(ukMonthStart(new Date("2026-07-15T12:00:00Z")).toISOString() === "2026-06-30T23:00:00.000Z" && ukMonthStart(new Date("2026-12-15T12:00:00Z")).toISOString() === "2026-12-01T00:00:00.000Z", "the monthly limit resets at midnight UK time, summer and winter");

    // ── Crew availability by WhatsApp (12 Dec 2026) ──────────────────────────
    const [cj, cw, cl] = crewOfferParams("Lighting technician\nfor Gala", "Sat 14 Dec,\tcall 22:00", "https://hub.example.test/crew-offer/abc");
    ok(cj === "Lighting technician for Gala" && cw === "Sat 14 Dec, call 22:00" && cl === "https://hub.example.test/crew-offer/abc", "crew availability values are one line each (WhatsApp refuses new lines and tabs)");
    ok(crewOfferParams("x".repeat(500), "y", "z")[0].length === 160, "a very long job name is shortened");
    const tok = "A".repeat(32);
    const [yes, no, stop] = crewButtonPayloads(tok, 42);
    ok(parseCrewReply(yes)?.answer === "available" && parseCrewReply(no)?.answer === "unavailable" && parseCrewReply(yes)?.token === tok, "the Yes and Can't do it buttons carry the offer and the answer");
    ok(parseCrewReply(stop)?.kind === "stop" && parseCrewReply(stop)?.crewId === 42, "Stop WhatsApps carries who to stop");
    ok(parseCrewReply("offer:short:yes") === null && parseCrewReply("hello") === null && parseCrewReply(undefined) === null, "anything else isn't a reply we act on");
    ok(readStopped("[3,4,\"x\"]").join() === "3,4" && readStopped("not json").length === 0 && readStopped(null).length === 0, "the stopped list is read safely");
    const sig = "sha256=" + createHmac("sha256", "s3cret").update("{}").digest("hex");
    ok(await signatureOk("{}", sig, "s3cret") && !(await signatureOk("{}", sig, "other")) && !(await signatureOk("{ }", sig, "s3cret")) && !(await signatureOk("{}", null, "s3cret")), "only replies signed by Meta with our app secret are accepted");
    ok((await anon("/api/crew-offer/whatsapp?hub.mode=subscribe&hub.verify_token=guess&hub.challenge=1")).status === 403, "Meta's set-up check needs our verify token");
    ok([401, 503].includes((await anon("/api/crew-offer/whatsapp", { method: "POST", body: JSON.stringify({ entry: [] }) })).status), "an unsigned reply is refused");

    // ── My Profile ───────────────────────────────────────────────────────────
    before.member = await db.user.findUnique({ where: { id: member.id }, select: { mobile: true, whatsappOptIn: true } });
    before.admin = await db.user.findUnique({ where: { id: admin.id }, select: { mobile: true, whatsappOptIn: true } });
    const m = await login(member.email), a = await login(admin.email);
    const patch = (who, body) => who("/api/users/me", { method: "PATCH", body: JSON.stringify(body) });
    await patch(m, { mobile: "" });
    let d = await json(await m("/api/users/me"));
    ok(d.mobile === null && d.whatsappOptIn === false && d.whatsappAvailable === false, "My Profile shows no number, not switched on, and WhatsApp not set up for the Hub yet");
    ok((await patch(m, { whatsappOptIn: true })).status === 400, "it can't be switched on without a number");
    ok((await patch(m, { mobile: "not a phone" })).status === 400, "a wrong number is refused with a reason");
    d = await json(await patch(m, { mobile: "07700 900123" }));
    ok(d.mobile === "07700 900123" && !d.whatsappOptIn, "the number is saved as typed");
    d = await json(await patch(m, { whatsappOptIn: true }));
    ok(d.whatsappOptIn === true, "…then they switch WhatsApp messages on");
    d = await json(await patch(m, { mobile: "" }));
    ok(d.mobile === null && d.whatsappOptIn === false, "removing the number switches them off");
    ok([401, 302, 307].includes((await anon("/api/users/me", { method: "PATCH", body: JSON.stringify({ mobile: "07700900123" }) })).status), "signed out, nothing changes");
    ok((await (await m("/notifications?tab=settings", { headers: { accept: "text/html" } })).text()).includes("Send me WhatsApp messages"), "My notifications → Settings has the WhatsApp section");

    // ── Hub Settings ─────────────────────────────────────────────────────────
    before.settings = await db.setting.findMany({ where: { key: { in: ["whatsapp_kinds", "whatsapp_monthly_cap"] } } });
    const W = "/api/admin/whatsapp";
    ok((await m(W)).status === 403 && (await m(W, { method: "PATCH", body: JSON.stringify({ cap: 1 }) })).status === 403, "only admins look after WhatsApp");
    d = await json(await a(W));
    ok(d.configured === false && typeof d.sentThisMonth === "number" && d.cap > 0, "admins see it isn't set up yet and the monthly limit");
    ok((await a(W, { method: "PATCH", body: JSON.stringify({ cap: -1 }) })).status === 400, "…and a limit below nothing");
    d = await json(await a(W, { method: "PATCH", body: JSON.stringify({ cap: 250 }) }));
    ok(d.cap === 250, "the limit is saved");
    const page = (await (await a("/admin/settings", { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(page.includes("Save limit") && page.includes("Not switched on yet"), "Hub Settings has the WhatsApp section, with what's not set up yet");
    ok((await a(W, { method: "POST" })).status === 409, "the test message says WhatsApp isn't set up on the server yet");

    // ── Notifications still work with WhatsApp chosen but not set up ────────
    await patch(m, { mobile: "07700 900123" }); await patch(m, { whatsappOptIn: true });
    await m("/api/notifications/settings", { method: "PUT", body: JSON.stringify({ kind: "task_assigned", hub: true, email: false, whatsapp: true }) });
    const logsBefore = await db.whatsAppLog.count();
    const r = await a("/api/tasks", { method: "POST", body: JSON.stringify({ title: "WhatsApp test task", assigneeUserId: member.id }) });
    before.task = (await json(r)).id;
    const n = await db.notification.findFirst({ where: { userId: member.id, body: "WhatsApp test task" } });
    ok(r.status === 201 && n?.title === "New task assigned to you", "a task assigned still notifies in the Hub");
    await new Promise(res => setTimeout(res, 300));
    ok((await db.whatsAppLog.count()) === logsBefore, "…and with WhatsApp not set up, nothing is tried or logged");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    await db.notificationPref.deleteMany({ where: { userId: member.id } }).catch(() => {});
    if (before.task) await db.task.delete({ where: { id: before.task } }).catch(() => {});
    await db.notification.deleteMany({ where: { body: "WhatsApp test task" } }).catch(() => {});
    if (before.member) await db.user.update({ where: { id: member.id }, data: before.member }).catch(() => {});
    if (before.admin) await db.user.update({ where: { id: admin.id }, data: before.admin }).catch(() => {});
    if (before.settings) {
      await db.setting.deleteMany({ where: { key: { in: ["whatsapp_kinds", "whatsapp_monthly_cap"] } } }).catch(() => {});
      for (const s of before.settings) await db.setting.create({ data: s }).catch(() => {});
    }
  }
});
