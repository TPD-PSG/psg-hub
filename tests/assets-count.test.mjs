import { run } from "./lib.mjs";
import { countReminderDue, countResult, expectedGroup, samePlace, OUT_ON_SHOWS, WITH_PEOPLE } from "../lib/assetCountCore.ts";

// Assets, stage 9 (15 Dec 2026): the yearly stock check (scan-round by location on a phone; missing items
// flagged to the keepers; March reminder) and the insurance list download. Done when: a full stock check
// can be done on a phone in one pass.
export default () => run("assets-count", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const made = { psg: null, settings: null, keepers: undefined, counts: [] };
  try {
    // The rules
    ok(samePlace(" Unit 2 ", "unit 2") && !samePlace("Unit 2", "Office"), "same place, whatever the case or spaces");
    ok(expectedGroup({ location: "Office", holder: "Sam", outOn: null }) === WITH_PEOPLE && expectedGroup({ location: "Office", holder: null, outOn: "ZZ" }) === OUT_ON_SHOWS && expectedGroup({ location: null, holder: null, outOn: null }) === "No location set", "kit is expected where it lives, with a person, or out on a show");
    ok(countReminderDue("2027-03-02", "2026-03-10") && !countReminderDue("2027-03-02", "2027-02-20") && !countReminderDue("2027-04-02", null), "the March reminder until a check has started since 1 February");
    const r0 = countResult([{ id: 1, group: "Office" }, { id: 2, group: "Office" }, { id: 3, group: WITH_PEOPLE }], [{ assetId: 1, wasLocation: null }]);
    ok(r0.missing.join() === "2" && r0.notSeenHeld.join() === "3" && r0.found === 1, "missing is what wasn't found and isn't with a person or out");

    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.keepers = await db.setting.findUnique({ where: { key: "assets.keepers" } });
    made.psg = await db.entity.create({ data: { name: "ZZ Count PSG", shortName: "ZZCO" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id }, create: { id: 1, psgEntityId: made.psg.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body) => who(url, { method: "POST", body: JSON.stringify(body) });
    const mk = async body => (await (await post(m, "/api/assets", { entityId: made.psg.id, ...body })).json()).asset;
    const memberRow = await db.user.findUnique({ where: { email: member.email }, select: { id: true } });
    const wait = async who => ((await (await who("/api/approvals")).json()).groups ?? []).find(g => g.key === "stockCheck")?.items ?? [];
    // Clear any check left going by a failed run
    await db.assetCount.updateMany({ where: { status: "counting", name: { startsWith: "ZZ" } }, data: { status: "closed" } });
    const going = await db.assetCount.count({ where: { status: "counting" } });

    const desk = await mk({ type: "office", name: "ZZ Count Desk", location: "ZZ Office", replacementValue: 400 });
    const chair = await mk({ type: "office", name: "ZZ Count Chair", location: "ZZ Office", replacementValue: 150 });
    const saw = await mk({ type: "power_tool", name: "ZZ Count Saw", location: "ZZ Workshop" });
    const laptop = await mk({ type: "it", name: "ZZ Count Laptop", replacementValue: 1200 });
    await post(m, `/api/assets/${laptop.id}/issue`, { userId: memberRow.id });

    // Only admins and keepers start one
    ok((await f("/api/assets/count")).status === 403 && (await c("/api/assets/count")).status === 403, "freelancers and clients don't see stock checks");
    ok((await post(m, "/api/assets/count", { entityId: made.psg.id })).status === 400, "a member who isn't a keeper can't start one");
    if (going) { ok(true, "(skipped: a real stock check is going)"); return; }
    let r = await post(a, "/api/assets/count", { entityId: made.psg.id, name: "ZZ Check" });
    const cnt = (await r.json()).count;
    made.counts.push(cnt.id);
    ok(r.status === 201, "an admin starts a stock check for one company");
    ok((await post(a, "/api/assets/count", { entityId: made.psg.id, name: "ZZ Second" })).status === 400, "only one at a time");

    let v = await (await m(`/api/assets/count/${cnt.id}`)).json();
    const g = n => v.groups.find(x => x.name === n);
    ok(v.expected === 4 && g("ZZ Office")?.expected === 2 && g("ZZ Workshop")?.expected === 1 && g(WITH_PEOPLE)?.expected === 1, "the round is grouped by location, with issued kit apart");

    // One pass on a phone: pick the location, scan each label
    const scan = async (number, location, moveHere) => (await (await post(m, `/api/assets/count/${cnt.id}`, { scan: { number, location, moveHere } })).json()).scan;
    let s = await scan(desk.number.toLowerCase(), "ZZ Office");
    ok(s.ok && s.message === "Counted", "any staff scan a label at the location (any case)");
    ok((await scan(desk.number, "ZZ Office")).message === "Already counted", "scanning twice doesn't count twice");
    s = await scan(`https://hub.example.test/a/${saw.number}`, "ZZ Office");
    ok(s.ok && s.wrongPlace === "ZZ Workshop", "a label scanned in the wrong place is counted and flagged (QR web addresses work too)");
    s = await scan(saw.number, "ZZ Office", true);
    ok(!(await scan("ZZ-NOPE", "ZZ Office")).ok, "an unknown label says so");
    v = await (await m(`/api/assets/count/${cnt.id}`)).json();
    ok(v.found === 2 && g("ZZ Office").found === 1, "progress shows found of expected per location");

    // Close: the chair is missing (the laptop is with someone, so it isn't)
    ok((await post(m, `/api/assets/count/${cnt.id}`, { close: true })).status === 400, "a member can't close it");
    v = await (await post(a, `/api/assets/count/${cnt.id}`, { close: true })).json();
    ok(v.count.status === "closed" && v.missing.length === 1 && v.missing[0].id === chair.id, "closing lists what's missing: the chair, not the laptop with its person");
    ok((await post(m, `/api/assets/count/${cnt.id}`, { scan: { number: chair.number, location: "ZZ Office" } })).status === 400, "a closed check takes no more scans");
    ok((await wait(a)).some(i => i.text === `Missing in ZZ Check: ${chair.number} ZZ Count Chair`), "the missing chair goes to the keepers (admins when none) in Waiting on you");
    ok(!(await wait(m)).some(i => i.text.includes(chair.number)), "not to other staff");
    // A named keeper gets it instead
    await db.setting.upsert({ where: { key: "assets.keepers" }, update: { value: JSON.stringify({ [made.psg.id]: [memberRow.id] }) }, create: { key: "assets.keepers", value: JSON.stringify({ [made.psg.id]: [memberRow.id] }) } });
    ok((await wait(m)).some(i => i.text.includes(chair.number)) && !(await wait(a)).some(i => i.text.includes(chair.number)), "with a keeper named, it's theirs");
    v = await (await post(m, `/api/assets/count/${cnt.id}`, { found: chair.id })).json();
    ok(v.missing[0].found && !(await wait(m)).some(i => i.text.includes(chair.number)), "found after the check: off the list");

    // Insurance list
    let ins = await (await m(`/api/assets/insurance?company=${made.psg.id}`)).json();
    ok(ins.rows.length === 4 && ins.total === 1750 && ins.missingValue === 1, "the insurance list: every item, the total, and how many have no value");
    const x = await m(`/api/assets/insurance?company=${made.psg.id}&format=xlsx`);
    const buf = Buffer.from(await x.arrayBuffer());
    ok(x.status === 200 && /spreadsheetml/.test(x.headers.get("content-type")) && buf.subarray(0, 2).toString() === "PK", "it downloads as a spreadsheet");
    await db.asset.update({ where: { id: chair.id }, data: { status: "disposed" } });
    ins = await (await m(`/api/assets/insurance?company=${made.psg.id}`)).json();
    ok(ins.rows.length === 3 && ins.total === 1600, "disposed kit is left off");
  } finally {
    if (made.counts.length) await db.assetCount.deleteMany({ where: { id: { in: made.counts } } });
    if (made.keepers === null) await db.setting.deleteMany({ where: { key: "assets.keepers" } });
    else if (made.keepers) await db.setting.update({ where: { key: "assets.keepers" }, data: { value: made.keepers.value } });
    if (made.psg) {
      await db.asset.deleteMany({ where: { entityId: made.psg.id } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null } }).catch(() => {});
      await db.entity.delete({ where: { id: made.psg.id } }).catch(() => {});
    }
  }
});
