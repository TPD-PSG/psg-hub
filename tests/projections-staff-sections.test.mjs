import { run } from "./lib.mjs";

// Finance › Projections staff plan: sections, job titles and drag-to-reorder (15 Dec 2026)
export default () => run("projections-staff-sections", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const [, , member, admin] = users;
  const made = {};
  try {
    made.entity = await db.entity.create({ data: { name: "ZZ Sections co", slug: "zz-sections-co" } });
    made.p = await db.projection.create({ data: { entityId: made.entity.id, yearEnd: new Date("2027-03-31") } });
    const v = await db.projectionVersion.create({ data: { projectionId: made.p.id, number: 1, label: "V1", firstWeek: new Date("2026-03-30"), weeks: 53, createdById: admin.id, weekNotes: "[]" } });
    const m = JSON.stringify(Array(12).fill(true));
    const mk = (role, office, i) => db.projectionStaff.create({ data: { versionId: v.id, role, office, salary: 30000, months: m, sortOrder: i } });
    const [a1, a2, b1] = [await mk("ZZ MD", "Management", 0), await mk("ZZ FD", "Management", 1), await mk("ZZ Carpenter", "Workshop", 2)];
    const a = await login(admin.email);
    const S = `/api/finance/projections/versions/${v.id}/staff`;

    let r = await a(`${S}/${b1.id}`, { method: "PATCH", body: JSON.stringify({ role: "ZZ Head carpenter", office: "Workshop" }) });
    ok(r.status === 200 && (await db.projectionStaff.findUnique({ where: { id: b1.id } })).role === "ZZ Head carpenter", "a job title can be changed");
    ok((await a(`${S}/${b1.id}`, { method: "PATCH", body: JSON.stringify({ role: "  " }) })).status === 400, "a job title can't be emptied");
    r = await a(S, { method: "POST", body: JSON.stringify({ role: "ZZ Junior", salary: 20000, office: "Workshop" }) });
    const jr = (await json(r)).id;
    ok(r.ok && (await db.projectionStaff.findUnique({ where: { id: jr } })).office === "Workshop", "a new person can go straight into a section");

    // drag the FD into Workshop, first; the junior up to the top of Management
    const order = [{ id: jr, section: "Management" }, { id: a1.id, section: "Management" }, { id: a2.id, section: "Workshop" }, { id: b1.id, section: "Workshop" }];
    r = await a(S, { method: "PATCH", body: JSON.stringify({ order }) });
    const after = await db.projectionStaff.findMany({ where: { versionId: v.id }, orderBy: { sortOrder: "asc" } });
    ok(r.status === 200 && after.map(x => x.id).join() === order.map(x => x.id).join() && after.map(x => x.office).join() === "Management,Management,Workshop,Workshop", "people can be put in a new order and moved between sections");
    ok((await a(S, { method: "PATCH", body: JSON.stringify({ order: order.slice(1) }) })).status === 409, "an order that misses someone is refused (the page is out of date)");
    ok((await a(S, { method: "PATCH", body: JSON.stringify({ order: [...order.slice(0, 3), { id: order[0].id, section: "" }] }) })).status === 409, "an order with someone twice is refused");
    r = await a(S, { method: "PATCH", body: JSON.stringify({ order: order.map(o => o.id === b1.id ? { ...o, section: "" } : o) }) });
    ok(r.ok && (await db.projectionStaff.findUnique({ where: { id: b1.id } })).office === null, "dragging someone into No section clears their section");

    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false, projections: true }) } });
    const pj = await login(member.email);
    ok((await pj(S, { method: "PATCH", body: JSON.stringify({ order }) })).status === 403, "reordering needs the See salaries tick, like any staff plan change");
    const g = await json(await a(`/api/finance/projections/versions/${v.id}`));
    ok(g.staff?.map(x => x.office).join() === "Management,Management,Workshop,", "the version sends each person's section in the new order");
    // a whole section moved: Workshop above Management
    r = await a(S, { method: "PATCH", body: JSON.stringify({ order: [{ id: a2.id, section: "Workshop" }, { id: jr, section: "Management" }, { id: a1.id, section: "Management" }, { id: b1.id, section: "" }] }) });
    const g2 = await json(await a(`/api/finance/projections/versions/${v.id}`));
    ok(r.ok && g2.staff?.map(x => x.office ?? "").join() === "Workshop,Management,Management,", "a whole section can be moved above another");
  } finally {
    if (made.p) await db.projection.delete({ where: { id: made.p.id } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: users[2].perms } }).catch(() => {});
  }
});
