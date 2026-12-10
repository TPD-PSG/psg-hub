import { run } from "./lib.mjs";

// Storage (10 Dec 2026): a ground plan behind a map area. Admins upload, resize and remove it; staff with
// Storage see it; PDFs, the fence and unknown areas are refused. Adds a ZP test area to the map and puts the
// map's areas back exactly as they were at the end.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
export default () => run("storage-plans", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const KEY = "storage.mapAreas";
  const before = await db.setting.findUnique({ where: { key: KEY } });
  const memberPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const A = await login(admin.email);
  try {
    const areas = before ? JSON.parse(before.value) : (await json(await A("/api/storage/spaces"))).areas;
    await db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: "[]" }, update: {} });
    await db.setting.update({ where: { key: KEY }, data: { value: JSON.stringify([...areas.filter(a => a.id !== "zp"), { id: "zp", label: "ZP test", kind: "building", x: 10, y: 10, w: 100, h: 100 }]) } });
    const post = (who, b) => who("/api/storage/plans", { method: "POST", body: JSON.stringify(b) });
    const good = { areaId: "zp", dataUrl: `data:image/png;base64,${PNG}`, name: "ZP plan.png", width: 1200, height: 760 };

    let r = await post(A, good), j = await json(r);
    ok(r.status === 201 && j.plan?.areaId === "zp" && j.plan.opacity === 0.5 && j.plan.width === 1200, "an admin puts a plan behind an area (half strength to start)");
    const id = j.plan?.id;
    r = await post(A, { ...good, name: "ZP plan 2.png" }); j = await json(r);
    ok(r.status === 201 && j.plan?.id === id && (await db.storageMapPlan.count({ where: { areaId: "zp" } })) === 1, "a new upload replaces the old plan, one per area");
    ok((await post(A, { ...good, dataUrl: "data:application/pdf;base64,AAAA" })).status === 400, "a PDF is refused (save it as an image first)");
    ok((await post(A, { ...good, areaId: "fence" })).status === 400 && (await post(A, { ...good, areaId: "nowhere" })).status === 400, "not behind the fence or an area that isn't on the map");
    ok((await post(A, { ...good, width: 0 })).status === 400, "an image with no size is refused");

    r = await A("/api/storage/plans", { method: "PATCH", body: JSON.stringify({ areaId: "zp", opacity: 0.8 }) });
    ok((await json(r)).plan?.opacity === 0.8, "how strongly it shows can be changed");
    ok((await A("/api/storage/plans", { method: "PATCH", body: JSON.stringify({ areaId: "zp", opacity: 2 }) })).status === 400, "opacity stays between 10% and 100%");

    j = await json(await A("/api/storage/spaces"));
    ok(j.plans?.some(p => p.id === id && p.areaId === "zp"), "the map's data carries the plan");
    r = await A(`/api/storage/plans/${id}`);
    ok(r.status === 200 && r.headers.get("content-type")?.startsWith("image/png"), "the image is served");

    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "storage"], allProductions: false }) } });
    const M = await login(member.email);
    ok((await M(`/api/storage/plans/${id}`)).status === 200, "staff with Storage see the plan");
    ok((await post(M, good)).status === 403 && (await M("/api/storage/plans?areaId=zp", { method: "DELETE" })).status === 403, "only an admin uploads or removes it");

    r = await A("/api/storage/plans?areaId=zp", { method: "DELETE" });
    ok(r.status === 200 && (await db.storageMapPlan.count({ where: { areaId: "zp" } })) === 0, "an admin takes the plan away");
    ok((await A("/api/storage/plans?areaId=zp", { method: "DELETE" })).status === 404, "nothing left to take away");
  } finally {
    await db.storageMapPlan.deleteMany({ where: { areaId: "zp" } });
    if (before) await db.setting.update({ where: { key: KEY }, data: { value: before.value } });
    else await db.setting.deleteMany({ where: { key: KEY } });
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
  }
});
