import { run } from "./lib.mjs";

// Group Health & Safety, stage 1 (10 Dec 2026): the scoring rules, the overview's real counts per
// company (incidents, actions, equipment checks, risk assessments), Needs you, the heat map, the
// company filter, admins linking Hub companies, and who may see it.
export default () => run("hs-overview", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const made = { entity: null, other: null, incidents: [], ras: [], machine: null, links: null };
  const DAY = 86400e3;
  try {
    const core = await import("../lib/hsCore.ts");
    const b = core.DEFAULT_BANDS;
    ok([1, 6].every(n => core.bandOf(n, b) === "low") && [8, 12].every(n => core.bandOf(n, b) === "medium") && [15, 16].every(n => core.bandOf(n, b) === "high") && [20, 25].every(n => core.bandOf(n, b) === "very_high"), "bands: Low 1–6, Medium 8–12, High 15–16, Very high 20–25");
    ok(JSON.stringify(core.parseBands('{"lowMax":9,"mediumMax":16,"highMax":20}')) === JSON.stringify({ lowMax: 9, mediumMax: 16, highMax: 20 }) && core.parseBands('{"lowMax":12,"mediumMax":8,"highMax":20}') === core.DEFAULT_BANDS && core.parseBands("rubbish") === core.DEFAULT_BANDS, "bands are a setting; nonsense falls back to the default");
    ok(core.firstScoreAbove(6) === 8 && core.firstScoreAbove(12) === 15, "a band's range starts at a score the grid can give: Medium 8–12, High 15–25");
    ok(core.residual({ likelihood: 4, severity: 5, revisedLikelihood: 2, revisedSeverity: null }).score === 10 && core.residual({ likelihood: 3, severity: 3, revisedLikelihood: null, revisedSeverity: null }).score === 9, "after controls: the revised scores, or the first ones if not re-scored");
    const g = core.heatMap([{ likelihood: 4, severity: 4, revisedLikelihood: null, revisedSeverity: null }, { likelihood: 5, severity: 5, revisedLikelihood: 2, revisedSeverity: 3 }, { likelihood: 9, severity: 1, revisedLikelihood: null, revisedSeverity: null }]);
    ok(g[3][3] === 1 && g[1][2] === 1 && g.flat().reduce((a, x) => a + x, 0) === 2, "heat map counts each hazard in its square after controls and skips bad scores");
    const now = new Date();
    ok(core.raInDate({ status: "current", reviewDue: new Date(now.getTime() + DAY) }, now) && !core.raInDate({ status: "current", reviewDue: new Date(now.getTime() - 2 * DAY) }, now) && !core.raInDate({ status: "draft", reviewDue: null }, now), "in date = current and not past its review");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    ok((await f("/api/hs/overview")).status === 403 && (await c("/api/hs/overview")).status === 403, "freelancers and clients don't see H&S");
    let d = await (await m("/api/hs/overview")).json();
    ok(d.companies.map(x => x.code).join() === "PSG,REN,TWS,STO", "four companies: PSG, Rentals & Crew, TWS, Cockshute and Storage (no Night Run)");
    ok(d.entities === null && d.me.admin === false, "staff don't get the admin links");

    // Link a ZZ company to TWS (admins only, one H&S company per Hub company)
    made.links = (await db.hsCompany.findMany({ select: { id: true, entityId: true } }));
    made.entity = await db.entity.create({ data: { name: "ZZ HS Workshop", slug: "zz-hs-workshop", hasSpace: true } });
    made.other = await db.entity.create({ data: { name: "ZZ HS Other" } });
    const tws = await db.hsCompany.findUnique({ where: { code: "TWS" } });
    const ren = await db.hsCompany.findUnique({ where: { code: "REN" } });
    ok((await m("/api/hs/companies", { method: "PUT", body: JSON.stringify({ links: [{ id: tws.id, entityId: made.entity.id }] }) })).status === 403, "only admins link Hub companies");
    ok((await a("/api/hs/companies", { method: "PUT", body: JSON.stringify({ links: [{ id: tws.id, entityId: made.entity.id }, { id: ren.id, entityId: made.entity.id }] }) })).status === 400, "one Hub company can't count towards two");
    ok((await a("/api/hs/companies", { method: "PUT", body: JSON.stringify({ links: [{ id: tws.id, entityId: made.entity.id }] }) })).status === 200, "an admin links TWS to its Hub company");
    d = await (await a("/api/hs/overview")).json();
    ok(d.entities.some(e => e.id === made.entity.id) && d.companies.find(x => x.code === "TWS").entityId === made.entity.id, "the link shows on the overview");
    const before = d.byCompany.TWS;

    // Real data: two workshop incidents (one an injury with time off), an overdue action, an overdue check, risk assessments
    const year = 2099, base = (await db.incident.aggregate({ where: { year }, _max: { number: true } }))._max.number ?? 900;
    const inc1 = await db.incident.create({ data: { entityId: made.entity.id, year, number: base + 1, kind: "near_miss", occurredAt: new Date(Date.now() - 10 * DAY), description: "ZZ near miss", reporterName: "ZZ" } });
    const inc2 = await db.incident.create({ data: { entityId: made.entity.id, year, number: base + 2, kind: "accident", occurredAt: new Date(Date.now() - 2 * DAY), description: "ZZ cut hand", reporterName: "ZZ", offWork: true } });
    made.incidents.push(inc1.id, inc2.id);
    await db.incidentAction.create({ data: { incidentId: inc1.id, text: "ZZ fit a guard", ownerId: member.id, dueDate: new Date(Date.now() - 3 * DAY) } });
    made.machine = await db.machine.create({ data: { entityId: made.entity.id, name: "ZZ Band saw", category: "machine", checks: { create: [{ kind: "pat", intervalMonths: 12, firstDue: new Date(Date.now() - 5 * DAY) }, { kind: "service", intervalMonths: 12, firstDue: new Date(Date.now() + 3 * DAY) }] } } });
    const ra = await db.hsRiskAssessment.create({ data: { companyId: tws.id, ref: "ZZ TWS 99.01", title: "ZZ Telehandler", status: "current", reviewDue: new Date(Date.now() + 30 * DAY), hazards: { create: [{ hazard: "ZZ load falls", likelihood: 4, severity: 4 }, { hazard: "ZZ trip", likelihood: 3, severity: 2, revisedLikelihood: 1, revisedSeverity: 2 }] } } });
    const ra2 = await db.hsRiskAssessment.create({ data: { companyId: tws.id, ref: "ZZ TWS 99.02", title: "ZZ Yard traffic", status: "to_write" } });
    made.ras.push(ra.id, ra2.id);

    d = await (await m("/api/hs/overview")).json();
    const k = d.byCompany.TWS;
    ok(k.incidents.total === before.incidents.total + 2 && k.incidents.nearMisses === before.incidents.nearMisses + 1, "TWS: both incidents in the last 90 days, one a near miss");
    ok(k.actions.open === before.actions.open + 1 && k.actions.overdue === before.actions.overdue + 1, "TWS: the open action, overdue");
    ok(k.checks.overdue === before.checks.overdue + 1 && k.checks.due === before.checks.due + 1, "TWS: the overdue PAT test and the service due within 7 days");
    ok(k.ras.total === before.ras.total + 1 && k.ras.inDate === before.ras.inDate + 1 && k.ras.toWrite === before.ras.toWrite + 1, "TWS: one assessment in date, one still to write");
    ok(d.heat[3][3] >= 1 && d.heat[0][1] >= 1, "heat map: L4 × S4 and the trip re-scored to L1 × S2");
    ok(d.highAfter.some(h => h.ref === "ZZ TWS 99.01" && h.likelihood * h.severity === 16), "the hazard still HIGH after controls is named");
    ok(d.needs.some(n => n.what === `Your action on INC-${year}-${String(base + 1).padStart(3, "0")}`), "Needs you: the member's own overdue action");
    ok(d.needs.some(n => n.what.startsWith("ZZ TWS 99.01") && n.detail.includes("HIGH (16)")), "Needs you: the HIGH hazard");
    ok(!d.needs.some(n => n.detail === "Decide if it's reportable"), "RIDDOR decisions and overdue checks are for the H&S leads, not every member");
    ok(!JSON.stringify(d).includes("ZZ cut hand"), "no incident details on the overview, only counts");
    const da = await (await a("/api/hs/overview")).json();
    ok(da.needs.some(n => n.detail === "Decide if it's reportable" && n.what.includes(String(base + 2).padStart(3, "0"))), "an admin is asked to decide RIDDOR on the injury with time off");
    ok(da.needs.some(n => n.what.includes("ZZ Band saw") && n.detail.startsWith("Check overdue")), "an admin sees the overdue check");
    ok(d.coming.some(x => x.what === "Review ZZ TWS 99.01 ZZ Telehandler"), "coming up: the assessment's review");

    // The company filter
    const t = await (await m("/api/hs/overview?company=TWS")).json();
    ok(t.company === "TWS" && t.totals.incidents.total === k.incidents.total && t.totals.checks.overdue === k.checks.overdue, "filtered to TWS, the totals are TWS's");
    const p = await (await m("/api/hs/overview?company=STO")).json();
    ok(p.company === "STO" && p.heat.flat().every(x => x === 0) && !p.needs.some(n => n.what.startsWith("ZZ")), "filtered to Storage, none of TWS's");
    ok((await (await m("/api/hs/overview")).json()).totals.incidents.total >= k.incidents.total, "the whole group adds every company up");

    // Someone limited to one Hub company only sees the H&S company it counts towards
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions"], allProductions: false, entityIds: [made.entity.id] }) } });
    const lim = await (await m("/api/hs/overview")).json();
    ok(lim.companies.map(x => x.code).join() === "TWS", "a person limited to one company sees just that company");
    await db.user.update({ where: { id: member.id }, data: { permissions: member.perms } });

    // The pages
    ok((await m("/health-safety")).status === 200 && (await m("/health-safety/incidents?company=TWS")).status === 200, "the overview and incidents pages load");
  } finally {
    if (made.ras.length) await db.hsRiskAssessment.deleteMany({ where: { id: { in: made.ras } } });
    if (made.incidents.length) await db.incident.deleteMany({ where: { id: { in: made.incidents } } });
    if (made.machine) await db.machine.deleteMany({ where: { id: made.machine.id } });
    if (made.links) for (const l of made.links) await db.hsCompany.update({ where: { id: l.id }, data: { entityId: l.entityId } });
    for (const e of [made.entity, made.other]) if (e) await db.entity.deleteMany({ where: { id: e.id } });
  }
});
