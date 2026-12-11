import crypto from "crypto";
import { run } from "./lib.mjs";
import { appsNeeded, checkDates, checkLinks, crewAppMode, inviteEmail, noEmail, readLinks } from "../lib/appSwitchoverCore.ts";

// Phone apps stage 10 (switch-over, 11 Dec 2026): store links, who has which app, "Get the app" (a Hub
// notification, email never to .test addresses, WhatsApp only when set up and chosen), the public Get
// the app page, and the web crew app's warning and switch-off. Sends only to its own test people, never
// "everyone". Own test data (example.test, ZZ names), and the two settings are put back at the end.
export default () => run("app-switchover", async ({ db, login, anon, users, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const IOS = "https://apps.apple.com/gb/app/psg-hub/id1234567890", PLAY = "https://play.google.com/store/apps/details?id=group.productionsolutions.hub";
  const day = n => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(Date.now() + n * 86_400_000));

  // The rules
  ok("links" in checkLinks({ psg: { ios: IOS, android: PLAY } }) && "error" in checkLinks({ psg: { ios: "https://example.com/app" } }) && "error" in checkLinks({ tws: { android: "https://play.google.com/store/search?q=x" } }), "store links must be App Store or Google Play addresses");
  ok(readLinks("not json").psg.ios === null, "bad saved links read as none");
  ok("error" in checkDates({ warnFrom: "2026-12-20", offFrom: "2026-12-19" }) && "dates" in checkDates({ warnFrom: "", offFrom: "2026-12-19" }), "switch-off can't be before the warning");
  ok(crewAppMode({ warnFrom: null, offFrom: null }, "2026-12-11") === "on" && crewAppMode({ warnFrom: "2026-12-11", offFrom: "2026-12-20" }, "2026-12-11") === "warn" && crewAppMode({ warnFrom: "2026-12-01", offFrom: "2026-12-11" }, "2026-12-11") === "off", "the web crew app warns, then turns off, on its dates");
  ok(noEmail("a@example.test") && noEmail("psg-review@app-review.invalid") && !noEmail("someone@production-solutions.group"), "test and review addresses never get email");
  ok(appsNeeded(["psg", "tws"], ["psg"]).join() === "tws", "only the apps not on a phone yet are needed");
  ok(!inviteEmail("<b>Sam</b> Lee", ["psg"], { psg: { ios: IOS, android: null }, tws: { ios: null, android: null } }, "https://hub/get-app").html.includes("<b>"), "names are escaped in the email");

  const keep = await db.setting.findMany({ where: { key: { in: ["app_store_links", "web_crew_app_dates"] } } });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { users: [], crew: [] };
  try {
    const admin = await login("test-admin@example.test"), member = await login("test-member@example.test");
    ok((await member("/api/admin/app-switchover")).status === 403 && (await member("/api/admin/app-switchover", { method: "POST", body: "{}" })).status === 403, "only admins see it or send");

    // Test people: crew with no app, crew with it on a phone, TWS crew (no TWS link yet)
    const pwHash = (await db.user.findUnique({ where: { email: users[0].email }, select: { passwordHash: true } })).passwordHash;
    const person = async (who, worksFor) => {
      const u = await db.user.create({ data: { email: `app-so-${who}-${tag}@example.test`, name: `ZZ SO ${who} ${tag}`, role: "crew", passwordHash: pwHash, permissions: JSON.stringify({ modules: [], allProductions: false }) } });
      const c = await db.crew.create({ data: { name: u.name, email: u.email, discipline: "ZZ Hand", worksFor, workerType: "crew", userId: u.id } });
      made.users.push(u.id); made.crew.push(c.id);
      return u;
    };
    const none = await person("none", "psg"), has = await person("has", "psg"), tws = await person("tws", "tws");
    await db.appDevice.create({ data: { userId: has.id, tokenHash: crypto.randomBytes(32).toString("hex"), app: "psg", name: "Test phone", platform: "ios" } });

    let r = await admin("/api/admin/app-switchover", { method: "PUT", body: JSON.stringify({ links: { psg: { ios: "https://example.com/x" } } }) });
    ok(r.status === 400, "a link that isn't a store's is refused");
    r = await admin("/api/admin/app-switchover", { method: "PUT", body: JSON.stringify({ links: { psg: { ios: IOS, android: PLAY }, tws: { ios: "", android: "" } }, dates: { warnFrom: "", offFrom: "" } }) });
    let s = await json(r);
    ok(r.status === 200 && s.links?.psg?.ios === IOS && s.links.tws.ios === null && s.mode === "on", "an admin saves the PSG Hub links; the web crew app works as now");
    const me = id => s.people?.find(p => p.id === id);
    ok(me(none.id)?.needs?.join() === "psg" && me(has.id)?.needs?.length === 0 && me(has.id)?.phones?.[0]?.platform === "ios" && me(tws.id)?.needs?.join() === "tws", "who has which app, and on what phone");
    ok(s.counts?.psg?.may >= 2 && s.counts.psg.have >= 1, "the counts");

    // Sending
    r = await admin("/api/admin/app-switchover", { method: "POST", body: JSON.stringify({ userIds: [none.id, has.id, tws.id] }) });
    s = await json(r);
    const n = await db.notification.findMany({ where: { userId: { in: [none.id, has.id, tws.id] }, kind: "app_invite" } });
    ok(r.status === 200 && s.sent?.asked === 1 && s.sent.emailed === 0 && s.sent.whatsapp === 0, "one asked; no email to a .test address, no WhatsApp here");
    ok(n.length === 1 && n[0].userId === none.id && n[0].link === "/get-app?app=psg" && /PSG Hub/.test(n[0].title), "it's in their Hub notifications, linking to the PSG Hub buttons");
    ok(s.sent?.skipped?.some(k => k.name.includes("has") && /already/.test(k.why)) && s.sent.skipped.some(k => k.name.includes("tws") && /no store link/.test(k.why)), "not sent to someone who has it, or for an app not in the stores yet");
    ok(!!s.people?.find(p => p.id === none.id)?.invitedAt, "when they were asked shows");
    s = await json(await admin("/api/admin/app-switchover", { method: "POST", body: JSON.stringify({ userIds: [none.id] }) }));
    ok(s.sent?.asked === 0 && /last day/.test(s.sent?.skipped?.[0]?.why ?? "") && await db.notification.count({ where: { userId: none.id, kind: "app_invite" } }) === 1, "not sent twice in a day");

    // The public page
    r = await anon("/get-app?app=psg");
    let html = await r.text();
    ok(r.status === 200 && html.includes(IOS) && html.includes("Google Play (Android)"), "the Get the app page needs no login and has the store buttons");
    html = await (await anon("/get-app?app=tws")).text();
    ok(html.includes("Not in the stores yet"), "…and says when an app isn't in the stores yet");

    // The web crew app
    const crew = await login(none.email);
    html = await (await crew("/crew-app")).text();
    ok(!html.includes("Use the app"), "the web crew app works as now with no dates");
    await admin("/api/admin/app-switchover", { method: "PUT", body: JSON.stringify({ dates: { warnFrom: day(0), offFrom: day(7) } }) });
    html = await (await crew("/crew-app")).text();
    ok(html.includes("Use the app") && html.includes("these pages stop working on") && html.includes(IOS) && html.includes('aria-label="Crew app"'), "from the warning date it says use the app, with the switch-off date, and still works");
    r = await admin("/api/admin/app-switchover", { method: "PUT", body: JSON.stringify({ dates: { warnFrom: day(-7), offFrom: day(0) } }) });
    ok((await json(r)).mode === "off", "from the switch-off date it's off");
    html = await (await crew("/crew-app")).text();
    ok(html.includes("The crew pages have moved") && html.includes(IOS) && !html.includes('aria-label="Crew app"'), "…and shows only the store buttons");
    ok((await (await crew("/api/crew-app/shifts")).status) === 200, "the app's own data still works");
  } finally {
    await db.setting.deleteMany({ where: { key: { in: ["app_store_links", "web_crew_app_dates"] } } });
    for (const k of keep) await db.setting.create({ data: { key: k.key, value: k.value } });
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
