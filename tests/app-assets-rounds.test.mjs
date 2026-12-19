import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 11b (19 Dec 2026): the scanning rounds, through the Hub's own Assets routes
// with the phone's sign-in. Company kit out to a site and back; the stock check (start, scan where you
// are, other place, close, found after); the TWS tool cage (sign out and back when TWS is set up, the
// refusal when it isn't). Own test data (example.test, a ZZ company and ZZ assets), removed at the end.
// Nobody is emailed. A stock check that's already going is left alone (its steps are skipped).
export default () => run("app-assets-rounds", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["mem", "adm"].map(x => `app-ar-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], assets: [], entity: null, count: null };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const mem = await user(emails[0], `ZZ AR Mem ${tag}`, "member"), adm = await user(emails[1], `ZZ AR Adm ${tag}`, "admin");
    made.users.push(mem.id, adm.id);
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body) => fetch(BASE + path, { method: body ? "POST" : "GET", redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const m = await phone(emails[0], "582471"), a = await phone(emails[1], "582472");

    const e = await db.entity.create({ data: { name: `ZZ Rounds Co ${tag}` } });
    made.entity = e.id;
    const asset = async (n, loc) => { const x = await db.asset.create({ data: { number: `A-ZZ${tag}${n}`, entityId: e.id, type: "tool", name: `ZZ Tool ${n}`, status: "spare", location: loc } }); made.assets.push(x.id); return x; };
    const a1 = await asset(1, "ZZ Shelf A"), a2 = await asset(2, "ZZ Shelf B"), a3 = await asset(3, "ZZ Shelf C");

    // Out to a site and back
    const site = `ZZ Site ${tag}`;
    ok((await m("/api/assets/out", { action: "out", numbers: [a1.number] })).status === 400, "out needs a show or a place");
    const out1 = await json(await m("/api/assets/out", { action: "out", numbers: [a1.number.toLowerCase()], site, dueBack: null }));
    ok(out1.results?.[0]?.ok === true && out1.results[0].message === `Out to ${site}`, "a scanned label goes out to the place (any case)");
    const out2 = await json(await m("/api/assets/out", { action: "out", numbers: [a1.number], site }));
    ok(out2.results?.[0]?.ok === false && /already out/.test(out2.results[0].message), "the same label again says it's already out");
    const page = await json(await m("/api/assets/out"));
    ok(Array.isArray(page.shows) && page.out?.some(r => r.asset.number === a1.number && r.where === site && !r.backAt), "the out list shows it with where it went");
    const back1 = await json(await m("/api/assets/out", { action: "back", numbers: [a1.number], notes: "ZZ fine" }));
    ok(back1.results?.[0]?.ok === true && (await db.asset.findUnique({ where: { id: a1.id } })).status === "spare", "scanned back: back on the shelf as spare");
    const back2 = await json(await m("/api/assets/out", { action: "back", numbers: [a1.number] }));
    ok(back2.results?.[0]?.ok === false && /wasn't down as out/.test(back2.results[0].message), "scanning back again says it wasn't out");

    // The stock check
    const going = await db.assetCount.count({ where: { status: "counting" } });
    if (going) ok(true, "stock check steps skipped: a check is already going on this Hub");
    else {
      const list = await json(await m("/api/assets/count"));
      ok(list.canRun === false && (await m("/api/assets/count", { entityId: e.id })).status === 400, "staff who aren't keepers can't start one");
      const st = await json(await a("/api/assets/count", { entityId: e.id, name: `ZZ Count ${tag}` }));
      made.count = st.count?.id ?? null;
      ok(!!made.count, "an admin starts a stock check for one company");
      const cid = made.count;
      const s1 = await json(await m(`/api/assets/count/${cid}`, { scan: { number: a1.number, location: "ZZ Shelf A", moveHere: false } }));
      ok(s1.scan?.ok === true && s1.scan.message === "Counted", "staff scan a label where it should be: counted");
      const s2 = await json(await m(`/api/assets/count/${cid}`, { scan: { number: a2.number, location: "ZZ Shelf A", moveHere: false } }));
      ok(s2.scan?.ok === true && s2.scan.wrongPlace === "ZZ Shelf B", "one found somewhere else says where the Hub had it");
      const s3 = await json(await m(`/api/assets/count/${cid}`, { scan: { number: a2.number, location: "ZZ Shelf A" } }));
      ok(s3.scan?.message === "Already counted", "scanning it twice counts it once");
      const v = await json(await m(`/api/assets/count/${cid}`));
      ok(v.expected === 3 && v.found === 2 && v.groups?.some(g => g.name === "ZZ Shelf C" && g.found === 0), "the round shows 2 of 3, place by place");
      ok((await m(`/api/assets/count/${cid}`, { close: true })).status === 400, "staff can't close it");
      const closed = await json(await a(`/api/assets/count/${cid}`, { close: true }));
      ok(closed.count?.status === "closed" && closed.missing?.length === 1 && closed.missing[0].number === a3.number, "closed: the one not scanned is missing");
      ok((await json(await m(`/api/assets/count/${cid}`, { scan: { number: a3.number } }))).error === "That stock check is closed", "no scanning once it's closed");
      const found = await json(await m(`/api/assets/count/${cid}`, { found: a3.id }));
      ok(found.missing?.[0]?.found === true, "found after the check comes off the missing list");
    }

    // The TWS tool cage
    const ic = await db.icSettings.findUnique({ where: { id: 1 } });
    const tws = ic?.twsEntityId ?? null;
    if (!tws) {
      const r = await m(`/api/assets/${a1.number}/cage`, {});
      ok(r.status === 400 && /Workshop Stoke/.test((await json(r)).error ?? ""), "with no TWS company set, the cage refuses (TWS kit only)");
      ok((await json(await m("/api/assets/cage"))).entityId === null, "the cage list says TWS isn't set up");
    } else {
      const t = await db.asset.create({ data: { number: `A-ZZ${tag}9`, entityId: tws, type: "tool", name: "ZZ Cage Drill", status: "spare" } });
      made.assets.push(t.id);
      ok((await m(`/api/assets/${t.number}/cage`, {})).status === 201, "a TWS tool signs out of the cage to you");
      ok((await json(await m("/api/assets/cage"))).out?.some(o => o.asset.number === t.number && o.personName === mem.name), "it shows as out of the cage");
      ok((await m(`/api/assets/${t.number}/return`, { condition: "faulty" })).status === 400, "putting it back faulty needs what's wrong");
      ok((await m(`/api/assets/${t.number}/return`, { condition: "good" })).status === 200 && (await db.asset.findUnique({ where: { id: t.id } })).status === "spare", "put back good: spare again");
    }
  } finally {
    if (made.count) { await db.assetCountScan.deleteMany({ where: { countId: made.count } }).catch(() => {}); await db.assetCount.delete({ where: { id: made.count } }).catch(() => {}); }
    const ids = made.assets;
    if (ids.length) {
      await db.assetCountScan.deleteMany({ where: { assetId: { in: ids } } }).catch(() => {});
      for (const t of ["assetOut", "assetIssue", "assetEvent"]) await db[t].deleteMany({ where: { assetId: { in: ids } } }).catch(() => {});
      await db.asset.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
    }
    if (made.entity) await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
