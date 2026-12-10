import { run } from "./lib.mjs";
import { incidentPath, isKind, ownerApi } from "../lib/incidentsCore.ts";

// Group Health & Safety, stage 6 (10 Dec 2026): incidents, actions and phones. A report from a phone
// filed straight to a group H&S company reaches the log, a linked risk assessment is reopened with a
// review action on the incident, the overview counts it, toolbox talks keep attendance, and My H&S
// lists what's left to sign. Own test data ("ZZ HI"), removed at the end.
export default () => run("hs-incidents", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  ok(isKind("hazard") && isKind("near_miss") && !isKind("nonsense"), "a hazard spotted is a kind of report");
  ok(incidentPath({ id: 5, productionId: null, hsCompanyId: 4 }) === "/health-safety/incidents?incident=5" && ownerApi({ productionId: null, hsCompanyId: 4 }) === "/api/hs/companies/4", "a company's own report lives on the group Incidents page");
  ok(incidentPath({ id: 5, productionId: 9, hsCompanyId: null }).startsWith("/productions/9"), "a show's report still lives on the show");

  const sto = await db.hsCompany.findUnique({ where: { code: "STO" } });
  const made = { ras: [], talks: [] };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    // STO has no Hub space locally, so reports go straight to the H&S company
    if (sto.entityId) await db.hsCompany.update({ where: { id: sto.id }, data: { entityId: null } });
    for (const [ref, title] of [["ZZ 99.01", "ZZ HI Container stacking"], ["ZZ 99.02", "ZZ HI Yard traffic"]]) {
      made.ras.push(await db.hsRiskAssessment.create({ data: { companyId: sto.id, ref, title, status: "current", reviewDue: new Date(Date.now() + 200 * 86400e3) } }));
    }
    const [ra1, ra2] = made.ras;

    ok((await f("/api/hs/me")).status === 403, "My H&S is for Hub staff");
    let me = await json(await m("/api/hs/me"));
    ok(Array.isArray(me.toSign) && Array.isArray(me.tickets) && Array.isArray(me.sites) && me.companies.some(c => c.code === "STO"), "My H&S: to sign, tickets, sites and the companies to report to");
    const opts = await json(await m("/api/hs/ras/options"));
    ok(opts.ras.some(r => r.id === ra1.id && r.company === "STO"), "staff can pick the risk assessment a report touches");

    // ── A phone report, naming the risk assessment ──
    const report = { kind: "hazard", occurredAt: new Date(Date.now() - 600e3).toISOString(), description: "ZZ HI Twist-lock missing on row B", location: "Cockshute yard", reporterName: "[Name]" };
    ok((await send(m, `/api/hs/companies/${sto.id}/incidents`, "POST", { ...report, raId: 999999 })).status === 400, "a made-up risk assessment is turned away");
    let r = await send(m, `/api/hs/companies/${sto.id}/incidents`, "POST", { ...report, raId: ra1.id });
    const made1 = await json(r);
    ok(r.status === 201 && /^INC-\d{4}-\d{3}$/.test(made1.ref) && made1.path === `/health-safety/incidents?incident=${made1.id}`, "a member reports a hazard from their phone");
    const inc = await db.incident.findUnique({ where: { id: made1.id }, include: { actions: true } });
    ok(inc.hsCompanyId === sto.id && inc.raId === ra1.id && inc.productionId == null && inc.entityId == null, "it's filed to the company, linked to the risk assessment");
    const back = await db.hsRiskAssessment.findUnique({ where: { id: ra1.id } });
    ok(back.reviewDue <= new Date() && back.reviewReason?.startsWith(made1.ref), "the risk assessment is reopened: due for review now, and says why");
    ok(inc.actions.length === 1 && inc.actions[0].text.startsWith(`Review ${ra1.ref}`) && inc.actions[0].ownerId === member.id && inc.actions[0].dueDate > new Date(), "and the incident gets an action to review it (no STO lead: whoever linked it)");
    ok(inc.status === "investigating", "the report moves on to investigating");
    const leadNote = await db.notification.findFirst({ where: { userId: admin.id, kind: "incident_reported", link: made1.path } });
    ok(!!leadNote, "the H&S leads are told");

    // ── The log, the overview and who can do what ──
    const hs = await json(await a("/api/health-safety"));
    ok(hs.incidents.some(i => i.id === made1.id && i.hsCompany?.code === "STO" && i.ra?.ref === ra1.ref), "it's in the group log with its company and risk assessment");
    ok((await m(`/api/incidents/${made1.id}`)).status === 200, "the member can open it (they reported it and own its action)");
    ok((await send(m, `/api/incidents/${made1.id}`, "PATCH", { investigation: "ZZ" })).status === 403, "but only a lead follows it up");
    const list = await json(await m(`/api/hs/companies/${sto.id}/incidents`));
    ok(list.manage === false && list.incidents.some(i => i.id === made1.id), "the company's list shows the member their own report");
    const ov = await json(await m("/api/hs/overview?company=STO"));
    ok(ov.byCompany.STO.incidents.total >= 1 && ov.needs.some(n => n.what === `Your action on ${made1.ref}`), "the overview counts it, and the review action is in the member's Needs you");

    // A lead links another risk assessment from the incident page; unlinking takes the link off
    r = await send(a, `/api/incidents/${made1.id}`, "PATCH", { raId: ra2.id });
    const after = await json(r);
    ok(r.status === 200 && after.ra?.id === ra2.id && after.actions.length === 2 && (await db.hsRiskAssessment.findUnique({ where: { id: ra2.id } })).reviewReason, "a lead links a different one: that one's reopened too");
    r = await send(a, `/api/incidents/${made1.id}`, "PATCH", { raId: null });
    ok(r.status === 200 && (await json(r)).ra == null, "and can unlink it");

    // ── Toolbox talks ──
    ok((await send(m, "/api/hs/toolbox", "POST", { companyId: sto.id, topic: "ZZ HI Stacking", givenOn: "2099-01-01", userIds: [admin.id] })).status === 400, "a talk can't be in the future");
    ok((await send(m, "/api/hs/toolbox", "POST", { companyId: sto.id, topic: "ZZ HI Stacking", givenOn: new Date().toISOString().slice(0, 10) })).status === 400, "someone has to have been there");
    r = await send(m, "/api/hs/toolbox", "POST", { companyId: sto.id, topic: "ZZ HI Stacking", givenOn: new Date().toISOString().slice(0, 10), place: "Cockshute yard", raId: ra1.id, userIds: [admin.id, member.id], names: ["ZZ HI Visitor"] });
    const talk = await json(r);
    made.talks.push(talk.id);
    ok(r.status === 201, "a member records a talk they gave");
    const att = await db.hsToolboxAttendee.findMany({ where: { talkId: talk.id } });
    ok(att.length === 3 && att.find(x => x.userId === member.id)?.signedAt && !att.find(x => x.userId === admin.id).signedAt, "three there: the giver signed, the others not yet");
    ok(!!(await db.notification.findFirst({ where: { userId: admin.id, kind: "hs_toolbox" } })), "staff who were there are asked to sign");
    me = await json(await a("/api/hs/me"));
    ok(me.toSign.some(t => t.talkId === talk.id && t.status === "sign"), "it's on the admin's My H&S to sign");
    const ov2 = await json(await a("/api/hs/overview"));
    ok(ov2.needs.some(n => n.what === "Sign the toolbox talk: ZZ HI Stacking"), "and in their Needs you");
    ok((await send(a, `/api/hs/toolbox/${talk.id}/sign`, "POST")).status === 200 && (await db.hsToolboxAttendee.findFirst({ where: { talkId: talk.id, userId: admin.id } })).signedAt, "they sign on their phone");
    ok((await send(f, `/api/hs/toolbox/${talk.id}/sign`, "POST")).status === 403, "a non-staff login can't");
    const visitor = att.find(x => !x.userId), adminRow = att.find(x => x.userId === admin.id);
    ok((await send(m, `/api/hs/toolbox/${talk.id}`, "PATCH", { paper: visitor.id })).status === 200 && (await db.hsToolboxAttendee.findUnique({ where: { id: visitor.id } })).via === "paper", "whoever gave it ticks the visitor as signed on paper");
    ok((await send(m, `/api/hs/toolbox/${talk.id}`, "PATCH", { paper: adminRow.id })).status === 409, "but can't sign for someone with a login");
    const page = await json(await m("/api/hs/toolbox"));
    const t = page.talks.find(x => x.id === talk.id);
    ok(t && t.manage && t.ra?.id === ra1.id && t.attendees.filter(x => x.signedAt).length === 3, "the talk shows everyone signed, with its risk assessment");
  } finally {
    await db.incident.deleteMany({ where: { description: { startsWith: "ZZ HI" } } }).catch(() => {});
    await db.hsToolboxTalk.deleteMany({ where: { topic: { startsWith: "ZZ HI" } } }).catch(() => {});
    await db.hsRiskAssessment.deleteMany({ where: { ref: { startsWith: "ZZ 99." } } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ kind: "hs_toolbox", title: { contains: "ZZ HI" } }, { body: { contains: "ZZ HI" } }, { title: { contains: "ZZ 99." } }] } }).catch(() => {});
    if (sto.entityId) await db.hsCompany.update({ where: { id: sto.id }, data: { entityId: sto.entityId } }).catch(() => {});
  }
});
