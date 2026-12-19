import { run } from "./lib.mjs";
import crypto from "crypto";
import { isWebhookUrl, isServiceUrl, maskWebhook, hubCard, channelPayload, verifyBotToken, teamsManifest, zip } from "../lib/teamsRules.ts";

// Microsoft Teams (2 Dec 2026): messages to people through the PSG Hub Teams app, and posts to
// channels through Workflows webhooks. Teams isn't set up locally, and nothing here calls Microsoft:
// the link rules, the signed-token check (with a key made here), the app package, and the admin side.
export default () => run("teams", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json();
  const made = { channels: [] };
  try {
    // ── Links ────────────────────────────────────────────────────────────────
    ok(isWebhookUrl("https://prod-12.uksouth.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?sig=x") && isWebhookUrl("https://default1234.ab.environment.api.powerplatform.com/powerautomate/automations/direct/workflows/x"), "Teams Workflows webhook links are accepted");
    ok(!isWebhookUrl("http://prod-12.uksouth.logic.azure.com/x") && !isWebhookUrl("https://logic.azure.com.evil.example/x") && !isWebhookUrl("https://evil.example/?h=logic.azure.com") && !isWebhookUrl("https://user:pw@prod.logic.azure.com/x") && !isWebhookUrl("https://prod.logic.azure.com:8443/x") && !isWebhookUrl("not a link"), "…anything else isn't (other sites, plain http, odd ports)");
    ok(isServiceUrl("https://smba.trafficmanager.net/uk/") && !isServiceUrl("https://evil.example/") && !isServiceUrl("http://smba.trafficmanager.net/uk/"), "the bot only ever talks back to Microsoft's own service");
    ok(maskWebhook("https://prod-12.uksouth.logic.azure.com/workflows/secret-part/xyz123") === "prod-12.uksouth.logic.azure.com …xyz123", "a saved webhook link is only shown by its end");
    const card = hubCard({ title: "Build confirmed: The Tempest", body: "TWS-0042", link: "/jobs/42" }, "https://hub.example.test");
    ok(card.type === "AdaptiveCard" && card.body[1].text === "Build confirmed: The Tempest" && card.actions[0].url === "https://hub.example.test/jobs/42", "the card has the heading, the details and an Open in the PSG Hub button");
    const sneaky = hubCard({ title: "Report [click](https://evil.example)", body: "Notes: see [here](https://evil.example)" }, "https://hub.example.test");
    ok(!/\]\(/.test(sneaky.body[1].text) && !/\]\(/.test(sneaky.body[2].text), "text from outside can't become a markdown link in the card (round 4)");
    ok(channelPayload(card).attachments[0].contentType === "application/vnd.microsoft.card.adaptive", "…sent to channels as Teams expects");

    // ── The Bot Framework's signed token ─────────────────────────────────────
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", endorsements: ["msteams"] };
    const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    const now = Math.floor(Date.now() / 1000);
    const sign = (claims, key = privateKey, kid = "k1") => {
      const enc = o => Buffer.from(JSON.stringify(o)).toString("base64url");
      const input = `${enc({ alg: "RS256", kid, typ: "JWT" })}.${enc(claims)}`;
      return `Bearer ${input}.${crypto.sign("RSA-SHA256", Buffer.from(input), key).toString("base64url")}`;
    };
    const good = { iss: "https://api.botframework.com", aud: "bot-app-id", exp: now + 600, nbf: now - 10, serviceurl: "https://smba.trafficmanager.net/uk/" };
    const check = (h, extra = {}) => verifyBotToken(h, { keys: [jwk], appId: "bot-app-id", serviceUrl: "https://smba.trafficmanager.net/uk/", ...extra });
    ok(check(sign(good)).ok, "a genuine message from Teams is accepted");
    ok(check(sign(good, other)).reason === "bad signature" && check(sign({ ...good, aud: "someone-else" })).reason === "wrong audience" && check(sign({ ...good, iss: "https://evil.example" })).reason === "wrong issuer", "…a forged signature, another bot's token or another issuer isn't");
    ok(check(sign({ ...good, exp: now - 3600 })).reason === "expired" && check(sign(good, privateKey, "k9")).reason === "unknown key" && check(null).reason === "no token", "…nor an old token, an unknown key, or none at all");
    ok(check(sign({ ...good, serviceurl: "https://evil.example/" })).reason === "service URL doesn't match" && verifyBotToken(sign(good), { keys: [{ ...jwk, endorsements: ["skype"] }], appId: "bot-app-id" }).reason === "key not for Teams", "…nor one sent to another service, or signed with a key that isn't for Teams");

    // ── The app package ──────────────────────────────────────────────────────
    const m = teamsManifest({ botId: "bot-app-id", hubUrl: "https://hub.example.test" });
    ok(m.id === "bot-app-id" && m.bots[0].botId === "bot-app-id" && m.bots[0].scopes.includes("personal") && m.validDomains[0] === "hub.example.test", "the Teams app is built for this Hub's bot, for one-to-one messages");
    const z = zip([{ name: "manifest.json", data: Buffer.from("{}") }, { name: "a.png", data: Buffer.from([1, 2, 3]) }]);
    const end = z.subarray(z.length - 22);
    ok(z.readUInt32LE(0) === 0x04034b50 && end.readUInt32LE(0) === 0x06054b50 && end.readUInt16LE(10) === 2, "the app package is a proper zip with its files");

    // ── Not set up: nothing happens ──────────────────────────────────────────
    ok((await anon("/api/teams/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "message" }) })).status === 503, "with Teams not set up, messages from Teams are turned away");
    const a = await login(admin.email), mm = await login(member.email);
    const T = "/api/admin/teams";
    ok((await mm(T)).status === 403 && (await mm(`${T}/channels`, { method: "POST", body: "{}" })).status === 403, "only admins set up Teams");
    let d = await json(await a(T));
    ok(d.configured === false && d.connected >= 0 && Array.isArray(d.channels) && d.catalogue.every(k => k.area !== "Your builds"), "admins see it isn't set up yet, and staff notifications to choose for channels");
    ok((await a(T, { method: "POST" })).status === 409 && (await a(`${T}/app-package`)).status === 409, "the test message and app download wait until it's set up");

    // ── Channels ─────────────────────────────────────────────────────────────
    const url = "https://prod-00.uksouth.logic.azure.com/workflows/teststest/triggers/manual/paths/invoke?sig=SECRETSIG123";
    ok((await a(`${T}/channels`, { method: "POST", body: JSON.stringify({ name: "H&S", webhookUrl: "https://evil.example/hook", kinds: [] }) })).status === 400, "a channel needs a real Teams webhook link");
    ok((await a(`${T}/channels`, { method: "POST", body: JSON.stringify({ name: "H&S", webhookUrl: url, kinds: ["drawing_to_sign"] }) })).status === 400, "…and only staff notifications");
    let r = await a(`${T}/channels`, { method: "POST", body: JSON.stringify({ name: "Test channel (fun only)", webhookUrl: url, kinds: ["fun_roundup"] }) });
    d = await json(r);
    const ch = d.channels.find(c => c.name === "Test channel (fun only)");
    if (ch) made.channels.push(ch.id);
    ok(r.status === 201 && ch?.kinds[0] === "fun_roundup" && !JSON.stringify(d).includes("SECRETSIG"), "a channel is added; its link never comes back to the browser in full");
    d = await json(await a(`${T}/channels/${ch.id}`, { method: "PATCH", body: JSON.stringify({ kinds: ["fun_roundup", "show_closed"], active: false }) }));
    ok(d.channels.find(c => c.id === ch.id).kinds.length === 2 && d.channels.find(c => c.id === ch.id).active === false, "its notifications can be changed, and it can be paused");
    ok((await a(`${T}/channels/${ch.id}`, { method: "PATCH", body: JSON.stringify({ webhookUrl: "https://evil.example/" }) })).status === 400, "…its link can only be swapped for another Teams one");
    ok((await a(`${T}/channels/${ch.id}`, { method: "DELETE" })).status === 200 && !(await db.teamsChannel.findUnique({ where: { id: ch.id } })), "…and removed");
    made.channels = [];
    ok(/Microsoft Teams/.test((await (await a("/admin/settings", { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "")), "Hub Settings has the Microsoft Teams section");

    // ── Each person's Teams tick ─────────────────────────────────────────────
    const TEAMS_ON = ["ticket_new", "idea_new", "app_down", "event_proposal_opened", "event_proposal_accepted", "event_client_update", "event_fee_due_build", "event_wrap_finance", "event_hours_over", "event_funds_received", "event_funds_waiting", "event_hold_expiring", "event_certs_missing", "event_checklist_overdue", "event_over_budget"]; // on by default (8 Dec 2026; app_down 16 Dec: Toby asked for Teams messages when an app goes down; Events proposals 19 Dec: the plan asks for a Teams alert when a client opens one; Events client updates and fee due at the build, stages 4.2–4.3; the plan's Events Teams alerts, stage 5.2)
    const S = "/api/notifications/settings";
    let s = await json(await mm(S));
    ok(s.teams === false && s.teamsLinked === false && s.kinds.every(k => k.teams === TEAMS_ON.includes(k.key)), "everyone starts with Teams off (bar the help desk, roadmap, app-down and events proposal alerts), and not connected");
    s = await json(await mm(S, { method: "PUT", body: JSON.stringify({ kind: "task_assigned", hub: true, email: false, whatsapp: false, teams: true }) }));
    ok(s.kinds.find(k => k.key === "task_assigned").teams === true, "they tick Teams for a notification");
    s = await json(await mm(S, { method: "PUT", body: JSON.stringify({ kind: "task_assigned", hub: true, email: true, whatsapp: false }) }));
    ok(s.kinds.find(k => k.key === "task_assigned").teams === true && s.kinds.find(k => k.key === "task_assigned").email === true, "…changing another tick leaves Teams as it was");
    ok((await mm(S, { method: "PUT", body: JSON.stringify({ kind: "task_assigned", hub: true, email: false, whatsapp: false, teams: "yes" }) })).status === 400, "odd values are refused");
    const html = (await (await mm("/notifications?tab=settings", { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(html.includes("Microsoft Teams") && html.includes(">Teams<"), "My notifications → Settings has the Teams column and box");
    d = await json(await a("/api/admin/notification-defaults"));
    ok(d.kinds.every(k => k.teams === TEAMS_ON.includes(k.key)), "the Hub's defaults have Teams too, off to start bar the help desk, roadmap, app-down and events proposal alerts");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.channels.length) await db.teamsChannel.deleteMany({ where: { id: { in: made.channels } } }).catch(() => {});
    await db.teamsChannel.deleteMany({ where: { name: "Test channel (fun only)" } }).catch(() => {});
    await db.notificationPref.deleteMany({ where: { userId: member.id } }).catch(() => {});
  }
});
