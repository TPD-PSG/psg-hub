import { run } from "./lib.mjs";
import { footprint, clampPos, nextCode, tierOf, statusOf, stackProblem, parseSpace, parseAreas, startingYard, StorageInputError, MAP_W, MAP_H, KINDS, DEFAULT_AREAS } from "../lib/storageCore.ts";

// Storage, stage 1 (9 Dec 2026): spaces, stacks and the site map. Uses its own ZT- spaces, removed at the end.
export default () => run("storage", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof StorageInputError; } };

  // ── The rules ───────────────────────────────────────────────────────────
  ok(footprint({ kind: "container40" }).w === 2 * footprint({ kind: "container20" }).w, "a 40ft is drawn twice as long as a 20ft");
  ok(footprint({ kind: "container40", turned: true }).h === KINDS.container40.w && footprint({ kind: "bay", turned: true }).w === KINDS.bay.w, "a turned container stands end-on; inside spaces don't turn");
  const c = clampPos(5000, -40, { kind: "container40" });
  ok(c.x === MAP_W - 130 && c.y === 0, "spaces stay inside the map");
  ok(nextCode("container20", false, ["C01", "C02", "C04"]) === "C03" && nextCode("bay", false, ["IN-1"]) === "IN-2" && nextCode("container40", true, []) === "P01", "the next free number: C.. outside, IN-.. inside, P.. for a planned plot");
  const sp = (id, kind, extra = {}) => ({ id, code: `S${id}`, kind, x: 0, y: 0, turned: false, planned: false, outOfUse: false, outOfUseReason: null, notes: null, stackedOnId: null, ...extra });
  const a = sp(1, "container40"), b = sp(2, "container40"), t20 = sp(3, "container20"), bay = sp(4, "bay"), plan = sp(5, "container40", { planned: true });
  let all = [a, b, t20, bay, plan];
  ok(!stackProblem(b, a, all) && !stackProblem(t20, a, all), "a 40ft or a 20ft can go on a 40ft");
  ok(/40ft can't sit on a 20ft/.test(stackProblem(a, t20, all)), "a 40ft can't go on a 20ft");
  ok(/Only containers/.test(stackProblem(bay, a, all)) && /Only containers/.test(stackProblem(a, bay, all)), "only containers stack");
  ok(/planned/.test(stackProblem(plan, a, all)) && /planned/.test(stackProblem(a, plan, all)), "planned plots stack only on planned plots");
  all = [a, { ...b, stackedOnId: 1 }, t20, bay, plan];
  ok(/two high/.test(stackProblem(t20, all[1], all)), "two high at most");
  ok(/already on S1/.test(stackProblem(t20, a, all)), "one container on top of another, not two");
  ok(/has a container on it/.test(stackProblem(a, sp(9, "container40"), all)), "a bottom box can't be lifted onto another");
  ok(tierOf(a, all) === "Bottom" && tierOf(all[1], all) === "Top" && tierOf(t20, all) === "Ground" && tierOf(bay, all) === "Inside", "each space knows if it's ground, bottom, top or inside");
  ok(statusOf(plan) === "Planned" && statusOf({ planned: false, outOfUse: true }) === "Out of use" && statusOf(a) === "Free", "status: planned, out of use or free");
  ok(throws(() => parseSpace({}, true)) && throws(() => parseSpace({ kind: "shed" }, true)), "a new space needs a known kind");
  ok(throws(() => parseSpace({ code: "c 1/2" }, false)) && parseSpace({ code: " c-8 " }, false).code === "C-8", "numbers are short: letters, numbers and dashes, kept in capitals");
  ok(throws(() => parseSpace({ planned: "yes" }, false)) && throws(() => parseSpace({ notes: "x".repeat(1001) }, false)), "ticks are ticks and notes have a limit");
  ok(parseAreas(DEFAULT_AREAS).length === DEFAULT_AREAS.length && throws(() => parseAreas([{ id: "a", kind: "lake" }])) && throws(() => parseAreas([{ id: "a", kind: "zone" }, { id: "a", kind: "zone" }])), "map areas: known kinds, one id each");
  const big = parseAreas([{ id: "x", label: "Huge", kind: "zone", x: -50, y: 9999, w: 99999, h: 10 }])[0];
  ok(big.x === 0 && big.w === MAP_W && big.y === MAP_H - 10, "map areas are kept on the map");
  const yard = startingYard();
  ok(yard.length === 7 && yard.filter(s => s.kind === "container20").length === 4 && yard.filter(s => s.kind === "container40").length === 3 && Math.max(...yard.map(s => s.x + KINDS[s.kind].w)) < 554 && Math.max(...yard.map(s => s.y + KINDS[s.kind].h)) < 210, "the starting yard: 4 × 20ft and 3 × 40ft in two rows, inside the yard");

  // ── The API ─────────────────────────────────────────────────────────────
  const A = await login(admin.email), M = await login(member.email), F = await login(freelancer.email), C = await login(client.email);
  const made = [];
  const add = async body => { const r = await A("/api/storage/spaces", { method: "POST", body: JSON.stringify(body) }); const j = await json(r); if (j.id) made.push(j.id); return { r, j }; };
  const patch = (as, id, body) => as(`/api/storage/spaces/${id}`, { method: "PATCH", body: JSON.stringify(body) });
  const memberPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const oldAreas = await db.setting.findUnique({ where: { key: "storage.mapAreas" } });
  try {
    ok((await F("/api/storage/spaces")).status === 403 && (await C("/api/storage/spaces")).status === 403, "freelancers and clients can't see Storage");
    ok((await M("/api/storage/spaces")).status === 403, "staff without the Storage tick can't see it");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "storage"], allProductions: false }) } });
    const M2 = await login(member.email);
    const seen = await json(await M2("/api/storage/spaces"));
    ok(Array.isArray(seen.spaces) && seen.areas?.length > 0 && seen.canEdit === false, "staff with Storage see the map and areas, but can't change it");

    let { r, j: c1 } = await add({ kind: "container40", code: "zt-1", x: 100, y: 400 });
    ok(r.status === 201 && c1.code === "ZT-1" && c1.x === 100, "an admin adds a container where they put it");
    ok((await add({ kind: "container20", code: "ZT-1" })).r.status === 409, "two spaces can't share a number");
    const { j: c2 } = await add({ kind: "container20", code: "ZT-2", x: 400, y: 400 });
    const { j: in1 } = await add({ kind: "bay", code: "ZT-IN" });
    ok(in1.y < 280, "a new inside space starts in the building");
    ok((await patch(M2, c1.id, { x: 10 })).status === 403 && (await M2("/api/storage/spaces", { method: "POST", body: JSON.stringify({ kind: "bay" }) })).status === 403, "staff without admin can't move or add spaces");

    let res = await json(await patch(A, c2.id, { stackOn: c1.id }));
    let top = res.spaces?.find(s => s.id === c2.id);
    ok(top?.stackedOnId === c1.id && top.x === 100 && top.y === 400, "stacking puts the top container exactly on the one below");
    r = await patch(A, in1.id, { stackOn: c1.id });
    ok(r.status === 400 && /Only containers/.test((await json(r)).error), "a bay can't be stacked");
    res = await json(await patch(A, c1.id, { x: 300, y: 380 }));
    top = res.spaces?.find(s => s.id === c2.id);
    ok(top?.x === 300 && top.y === 380, "moving the bottom container moves the one on top");
    res = await json(await patch(A, c2.id, { x: 320, y: 390 }));
    ok(res.spaces?.find(s => s.id === c1.id)?.x === 320, "dragging the top box moves the whole stack");
    r = await A(`/api/storage/spaces/${c1.id}`, { method: "DELETE" });
    ok(r.status === 400 && /ZT-2 is on top/.test((await json(r)).error), "a container with one on top can't be removed");
    r = await patch(A, c1.id, { kind: "bay" });
    ok(r.status === 400, "a stacked container can't become a bay");
    res = await json(await patch(A, c2.id, { stackOn: null }));
    top = res.spaces?.find(s => s.id === c2.id);
    ok(top?.stackedOnId === null && top.y > 390, "taking it off puts it down just beside the stack");
    res = await json(await patch(A, c1.id, { outOfUse: true, outOfUseReason: "Door seal leaking" }));
    ok(res.spaces?.find(s => s.id === c1.id)?.outOfUseReason === "Door seal leaking", "a space can be marked out of use, with why");
    res = await json(await patch(A, c1.id, { outOfUse: false }));
    ok(res.spaces?.find(s => s.id === c1.id)?.outOfUseReason === null, "back in use clears the reason");

    const areas = [...DEFAULT_AREAS.map(x => ({ ...x })), { id: "zt-shed", label: "ZT shed", kind: "zone", x: 10, y: 10, w: 50, h: 50 }];
    ok((await M2("/api/storage/areas", { method: "PUT", body: JSON.stringify({ areas }) })).status === 403, "only an admin changes the map areas");
    r = await A("/api/storage/areas", { method: "PUT", body: JSON.stringify({ areas }) });
    ok(r.status === 200 && (await json(await A("/api/storage/spaces"))).areas.some(x => x.id === "zt-shed"), "an admin moves, resizes or adds map areas");
    ok((await A("/api/storage/spaces", { method: "POST", body: JSON.stringify({ startingYard: true }) })).status === 409, "the starting yard only goes on an empty map");
  } finally {
    for (const id of made.reverse()) await db.storageSpace.updateMany({ where: { stackedOnId: id }, data: { stackedOnId: null } });
    await db.storageSpace.deleteMany({ where: { id: { in: made } } });
    if (oldAreas) await db.setting.update({ where: { key: "storage.mapAreas" }, data: { value: oldAreas.value } });
    else await db.setting.deleteMany({ where: { key: "storage.mapAreas" } });
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
  }
});
