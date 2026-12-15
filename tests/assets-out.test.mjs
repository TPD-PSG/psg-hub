import crypto from "node:crypto";
import { run } from "./lib.mjs";
import { outOverdue, parseNumbers, parseOutTarget } from "../lib/assetOutsCore.ts";
import { autoTicks } from "../lib/closeDownCore.ts";

// Assets, stage 8 (15 Dec 2026): company kit scanned out to a show or site and back at the get-out (on the
// show's Close-down; not back = flagged to the show's PM), and moving items between Assets and Kit and
// stock (director approves, Finance told). Done when: kit not scanned back at a get-out is flagged to the PM.
export default () => run("assets-out", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { psg: null, settings: null, show: null, product: null, units: [] };
  const day = d => new Date(Date.now() + d * 864e5);
  try {
    // The rules
    ok(parseNumbers("a-0001, A-0002\n#a-0001").join() === "A-0001,A-0002", "scans and typed lists: one each, upper case, no #");
    ok(outOverdue("2026-12-14T12:00:00Z", "2026-12-15") && !outOverdue("2026-12-15T12:00:00Z", "2026-12-15") && !outOverdue(null, "2026-12-15"), "overdue once its get-out day has gone");
    let threw = ""; try { parseOutTarget({}); } catch (e) { threw = e.message; }
    ok(/show/.test(threw), "it has to go to a show or a named site");
    ok(autoTicks({ finalReport: false, lessons: 0, crewOnShow: [], crewRated: [], suppliersRated: 0, companyKitSent: 2, companyKitOut: 1 }).companyKitBack === false
      && autoTicks({ finalReport: false, lessons: 0, crewOnShow: [], crewRated: [], suppliersRated: 0, companyKitSent: 2, companyKitOut: 0 }).companyKitBack === true, "the close-down line ticks once everything sent is back");

    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.psg = await db.entity.create({ data: { name: "ZZ Out PSG", shortName: "ZZOP" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id }, create: { id: 1, psgEntityId: made.psg.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: JSON.stringify(body) });
    const mk = async body => (await (await post(m, "/api/assets", { entityId: made.psg.id, ...body })).json()).asset;
    const memberRow = await db.user.findUnique({ where: { email: member.email }, select: { id: true } });
    const wait = async (who, key) => ((await (await who("/api/approvals")).json()).groups ?? []).find(g => g.key === key)?.items ?? [];

    // A show whose get-out was yesterday, with the member on its team
    made.show = await db.production.create({ data: { name: `ZZ Out Show ${tag}`, type: "show", startDate: day(-10), endDate: day(-1) } });
    await db.productionTeam.create({ data: { productionId: made.show.id, userId: memberRow.id } });
    const drill = await mk({ type: "power_tool", name: "ZZ Out Drill" });
    const saw = await mk({ type: "power_tool", name: "ZZ Out Saw", cost: 300 });
    const laptop = await mk({ type: "it", name: "ZZ Out Laptop" });
    await post(m, `/api/assets/${laptop.id}/issue`, { userId: memberRow.id });

    ok((await post(f, "/api/assets/out", { action: "out", numbers: drill.number, productionId: made.show.id })).status === 403 && (await post(c, "/api/assets/out", { action: "out", numbers: drill.number, productionId: made.show.id })).status === 403, "freelancers and clients can't scan kit out");
    let d = await (await post(m, "/api/assets/out", { action: "out", numbers: `${drill.number} ${saw.number} ${laptop.number} ZZ-NOPE`, productionId: made.show.id })).json();
    const res = n => d.results.find(r => r.number === n);
    ok(res(drill.number).ok && res(saw.number).ok, "staff scan kit out to the show");
    ok(!res(laptop.number).ok && /has it/.test(res(laptop.number).message) && !res("ZZ-NOPE").ok, "kit someone has, and unknown numbers, aren't sent");
    d = await (await post(m, "/api/assets/out", { action: "out", numbers: drill.number, site: "ZZ Elsewhere" })).json();
    ok(!d.results[0].ok && /already out/.test(d.results[0].message), "it can't go out twice");
    const out = await db.assetOut.findFirst({ where: { assetId: drill.id, backAt: null } });
    ok(out.dueBack?.toISOString() === made.show.endDate.toISOString(), "it's due back on the show's last day");
    ok((await (await m(`/api/assets/${drill.id}`)).json()).asset.outs?.[0]?.production?.name === made.show.name, "the asset shows where it is");
    ok((await post(m, `/api/assets/${drill.id}/issue`, { userId: memberRow.id })).status === 400, "kit out on a show can't be issued to someone");

    // On the show's Close-down
    let cd = await (await a(`/api/productions/${made.show.id}/closedown`)).json();
    ok(cd.companyKit?.length === 2 && cd.companyKit.every(k => k.overdue) && cd.auto.companyKitBack === false, "the show's Close-down lists the kit, overdue, line not ticked");

    // DONE WHEN: not scanned back at the get-out = flagged to the PM
    let items = await wait(m, "kitNotBack");
    ok(items.some(i => i.text === `Not back from ${made.show.name}: ${drill.number} ZZ Out Drill`) && items.some(i => i.text.includes(saw.number)), "DONE WHEN: kit not back after the get-out is flagged to the show's PM in Waiting on you");
    ok(!(await wait(a, "kitNotBack")).some(i => i.text.includes(made.show.name)), "not to people who aren't on the show");
    d = await (await post(m, "/api/assets/out", { action: "back", numbers: drill.number })).json();
    ok(d.results[0].ok && (await db.asset.findUnique({ where: { id: drill.id } })).status === "spare", "scanned back: it's a spare again");
    items = await wait(m, "kitNotBack");
    ok(!items.some(i => i.text.includes(drill.number)) && items.some(i => i.text.includes(saw.number)), "only what's still out stays flagged");
    await post(m, "/api/assets/out", { action: "back", numbers: saw.number });
    cd = await (await a(`/api/productions/${made.show.id}/closedown`)).json();
    ok(cd.auto.companyKitBack === true && cd.companyKit.every(k => k.backAt), "all back: the close-down line ticks itself");
    d = await (await post(m, "/api/assets/out", { action: "back", numbers: saw.number })).json();
    ok(!d.results[0].ok && /wasn't down as out/.test(d.results[0].message), "scanning back something not out says so");

    // A site, not a show: flagged to whoever sent it
    await post(m, "/api/assets/out", { action: "out", numbers: drill.number, site: `ZZ Site ${tag}`, dueBack: day(-2).toISOString().slice(0, 10) });
    ok((await wait(m, "kitNotBack")).some(i => i.text === `Not back from ZZ Site ${tag}: ${drill.number} ZZ Out Drill`), "kit late back from another site goes to whoever sent it out");
    await post(m, "/api/assets/out", { action: "back", numbers: drill.number });

    // Moving kit: Assets → Kit and stock and back again, same label and history
    made.product = await db.rentalProduct.create({ data: { entityId: made.psg.id, name: `ZZ Out Kit ${tag}` } });
    ok((await post(m, "/api/assets/moves", { toKit: { assetId: saw.id, productId: made.product.id } })).status === 400, "a move needs a reason");
    let mv = await (await post(m, "/api/assets/moves", { toKit: { assetId: saw.id, productId: made.product.id, reason: "ZZ hire it out" } })).json();
    const move = mv.list.find(x => x.assetId === saw.id && x.status === "pending");
    ok(!!move && move.financeNeeded, "staff ask to move the saw into Kit and stock; it has a cost, so Finance will be told");
    ok((await wait(a, "assetMoves")).some(i => i.text.startsWith(`Approve the move: ${saw.number}`)), "the directors see it in Waiting on you");
    ok((await post(m, `/api/assets/moves/${move.id}`, { decide: { approve: true } })).status === 400, "a member can't approve it");
    await post(a, `/api/assets/moves/${move.id}`, { decide: { approve: true } });
    const unit = await db.rentalUnit.findUnique({ where: { barcode: saw.number } });
    made.units.push(saw.number);
    ok(unit?.productId === made.product.id && unit.purchaseCost === 300 && (await db.asset.findUnique({ where: { id: saw.id } })).status === "moved", "approved: it's a kit unit with the same barcode, and Moved in Assets");
    ok((await wait(a, "assetMoves")).some(i => i.text.startsWith(`Update Sage for the move: ${saw.number}`)), "Finance is told to update Sage");
    await post(a, `/api/assets/moves/${move.id}`, { financeDone: true });
    ok(!(await wait(a, "assetMoves")).some(i => i.text.includes(saw.number)), "Sage updated: off the list");
    ok((await post(m, `/api/assets/${saw.id}`, { status: "spare" }, "PATCH")).status === 400, "a moved asset can't just be edited back");
    ok(!(await (await m("/api/assets/insurance")).json()).list.some(x => x.id === saw.id), "a moved asset is off the Assets insurance list");
    mv = await (await post(m, "/api/assets/moves", { toAsset: { barcode: saw.number, type: "power_tool", reason: "ZZ back to the workshop" } })).json();
    await post(a, `/api/assets/moves/${mv.list.find(x => x.unitId === unit.id && x.status === "pending").id}`, { decide: { approve: true } });
    const back = await db.asset.findUnique({ where: { id: saw.id } });
    ok(back.status === "spare" && (await db.rentalUnit.findUnique({ where: { id: unit.id } })).status === "retired", "and back again: the same asset record (history kept), the kit unit retired");
    ok((await db.assetEvent.count({ where: { assetId: saw.id, kind: "moved" } })) >= 3, "the moves are in its history");

    // A kit unit with an all-digits barcode keeps it as its asset number
    const code = `0${String(crypto.randomInt(1e6, 9e6))}`;
    const u2 = await db.rentalUnit.create({ data: { productId: made.product.id, barcode: code, purchaseCost: null } });
    made.units.push(code);
    mv = await (await post(m, "/api/assets/moves", { toAsset: { barcode: code, type: "power_tool", reason: "ZZ ours now" } })).json();
    const mv2 = mv.list.find(x => x.unitId === u2.id);
    ok(mv2 && !mv2.financeNeeded, "no purchase cost: Finance isn't needed");
    d = await (await post(a, `/api/assets/moves/${mv2.id}`, { decide: { approve: false } }));
    ok(d.status === 400, "turning a move down needs a reason");
    await post(a, `/api/assets/moves/${mv2.id}`, { decide: { approve: true } });
    const viaLabel = await (await m(`/api/assets/${code}`)).json();
    ok(viaLabel.asset?.number === code && viaLabel.asset.entityId === made.psg.id, "the asset opens from its old kit label");
  } finally {
    if (made.psg) {
      await db.assetTransfer.deleteMany({ where: { label: { contains: "ZZ" } } });
      await db.asset.deleteMany({ where: { entityId: made.psg.id } });
      if (made.units.length) await db.rentalUnit.deleteMany({ where: { barcode: { in: made.units } } });
      if (made.product) await db.rentalProduct.delete({ where: { id: made.product.id } }).catch(() => {});
      if (made.show) await db.production.delete({ where: { id: made.show.id } }).catch(() => {});
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null } }).catch(() => {});
      await db.entity.delete({ where: { id: made.psg.id } }).catch(() => {});
    }
  }
});
