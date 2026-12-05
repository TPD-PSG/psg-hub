import { run, BASE } from "./lib.mjs";
import { cleanContent, costerTotals, insertDay, isContingency, pliState, starterContent, copyContent, contentKey, templateFrom, parseTemplate } from "../lib/staffingCoster.ts";

// Staffing costers (crewing on productions, 3 Dec 2026): the PM's day-by-day crew costing, sent for
// sign-off three ways (the producer by an emailed link, someone at PSG, or agreed outside the Hub).
// Signed off, each department's total goes onto the Budget as its own line with its account code.
export default () => run("staffing-costers", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The sums (no database) ─────────────────────────────────────────────────
  const D = [{ id: "d0", label: "Paperwork / Advance", date: null }, { id: "d1", label: "Travel / In", date: "2099-03-02" }, { id: "d2", label: "In", date: "2099-03-03" }];
  const pure = {
    days: D, notes: "x",
    departments: [{ id: "carp", name: "Carpenters", code: "4010" }, { id: "lx", name: "Lighting", code: "4020" }],
    rows: [
      { id: "r1", deptId: "carp", position: "Production Carpenter", rate: 355, days: { d0: 0.5, d1: 1, d2: 1 } },
      { id: "r2", deptId: "lx", position: "Production Electrician", rate: "375", days: { d1: "1", d2: 0.5 } },
      { id: "r3", deptId: "lx", position: "Contingency", rate: null, days: { d1: 1 } },
    ],
  };
  let t = costerTotals(pure);
  ok(t.rows.find(r => r.id === "r1").total === 887.5 && t.rows.find(r => r.id === "r1").days === 2.5, "row total = days × rate (2.5 × £355 = £887.50)");
  ok(t.rows.find(r => r.id === "r2").total === 562.5, "typed numbers still add up (1.5 × £375)");
  ok(t.rows.find(r => r.id === "r3").total === 0 && t.rows.find(r => r.id === "r3").days === 1, "no rate yet: the days count, the cost is 0");
  ok(t.departments.find(d => d.id === "lx").total === 562.5 && t.departments.find(d => d.id === "lx").days === 2.5, "department totals");
  ok(t.total === 1450 && t.days === 5, "grand total £1,450 over 5 days");
  {
    // Every department ends with a Contingency row (5 Dec 2026)
    const setup = { days: [], notes: null, departments: [
      { name: "Rigging", code: null, rows: [{ position: "Lead Rigger", rate: 385 }, { position: "Rigger", rate: 360 }] },
      { name: "Sound", code: null, rows: [{ position: "contingency", rate: 360 }, { position: "Sound No 1", rate: 385 }] },
    ] };
    const sc = starterContent({ template: true, start: "2027-01-04", count: 2, setup });
    const by = name => sc.rows.filter(r => r.deptId === sc.departments.find(d => d.name === name).id).map(r => r.position);
    ok(JSON.stringify(by("Rigging")) === JSON.stringify(["Lead Rigger", "Rigger", "Contingency"]) && sc.rows.find(r => r.position === "Contingency").rate === null, "a department with no Contingency row gets one at the end");
    ok(JSON.stringify(by("Sound")) === JSON.stringify(["Sound No 1", "contingency"]) && sc.rows.find(r => r.position === "contingency").rate === 360, "a Contingency row moves to the end and keeps its rate");
    const psg = starterContent({ template: true, count: 1 });
    ok(psg.departments.every(d => { const rs = psg.rows.filter(r => r.deptId === d.id); return isContingency(rs[rs.length - 1].position); }), "every department in PSG's standard setup ends with Contingency");
    // Add a day before or after another (5 Dec 2026)
    const run = { departments: [], notes: null, rows: [{ id: "r", deptId: "x", position: "", crewId: null, name: null, rate: 100, days: { a: 1, c: 1 } }],
      days: [{ id: "p", label: "Paperwork", date: null }, { id: "a", label: "In", date: "2026-12-07" }, { id: "b", label: "", date: "2026-12-08" }, { id: "c", label: "", date: "2026-12-09" }, { id: "e", label: "", date: "2026-12-12" }] };
    const ds = c => c.days.map(d => `${d.id}:${d.date ?? "-"}`).join(" ");
    ok(ds(insertDay(run, "a", "after", "n")) === "p:- a:2026-12-07 n:2026-12-08 b:2026-12-09 c:2026-12-10 e:2026-12-12", "a day after Monday takes Tuesday; the days after move along, and the gap before Saturday soaks it up");
    ok(ds(insertDay(run, "a", "before", "n")) === "p:- n:2026-12-06 a:2026-12-07 b:2026-12-08 c:2026-12-09 e:2026-12-12", "a day before the first day takes the day before it");
    ok(ds(insertDay(run, "c", "before", "n")) === "p:- a:2026-12-06 b:2026-12-07 n:2026-12-08 c:2026-12-09 e:2026-12-12", "a day before Wednesday takes Tuesday; the days before move back");
    ok(ds(insertDay(run, "e", "after", "n")) === "p:- a:2026-12-07 b:2026-12-08 c:2026-12-09 e:2026-12-12 n:2026-12-13", "a day after the last day goes on the end");
    ok(ds(insertDay(run, "p", "after", "n")) === "p:- n:- a:2026-12-07 b:2026-12-08 c:2026-12-09 e:2026-12-12", "next to an undated day, the new day has no date");
    const moved = insertDay(run, "a", "after", "n");
    ok(moved.rows[0].days.a === 1 && moved.rows[0].days.c === 1 && !moved.rows[0].days.n && insertDay(run, "zz", "after") === run, "days worked stay with their day; an unknown day changes nothing");
  }
  ok(t.perDay.find(d => d.id === "d1").people === 3 && t.perDay.find(d => d.id === "d1").cost === 730, "each day: people and cost");
  let c = cleanContent({ ...pure, rows: [{ ...pure.rows[0], days: { d1: 3, d2: 12.5 } }] });
  ok(!("error" in c) && c.data.rows[0].days.d1 === 3 && c.data.rows[0].days.d2 === 12.5, "a cell can be more than 2 (e.g. 3 people on one position)");
  ok(costerTotals(c.data).rows[0].total === 5502.5, "…and is costed as days × rate");
  ok("error" in cleanContent({ ...pure, rows: [{ ...pure.rows[0], days: { d1: 100 } }] }) && "error" in cleanContent({ ...pure, rows: [{ ...pure.rows[0], days: { d1: "lots" } }] }), "but a number, and no more than 99");
  ok("error" in cleanContent({ ...pure, rows: [{ ...pure.rows[0], rate: -5 }] }), "a rate can't be negative");
  c = cleanContent({ ...pure, rows: [{ id: "r9", deptId: "carp", position: " ", rate: "", days: { d1: "", d2: null } }, { ...pure.rows[0], rate: "£1,250" }] });
  ok(!("error" in c) && c.data.rows[0].position === "" && c.data.rows[0].rate === null && !Object.keys(c.data.rows[0].days).length && c.data.rows[1].rate === 1250, "blank positions, rates and cells are fine; a rate can be typed as £1,250");
  ok(costerTotals({ ...pure, rows: [{ ...pure.rows[0], rate: "£1,000" }] }).rows[0].total === 2500, "the totals read £1,000 while it's being typed");
  ok("error" in cleanContent({ ...pure, rows: [{ ...pure.rows[0], deptId: "nope" }] }), "every row needs a department on the coster");
  ok("error" in cleanContent({ ...pure, departments: [...pure.departments, { id: "x2", name: "lighting", code: null }] }), "a department can't be on twice");
  ok("error" in cleanContent({ ...pure, days: [{ id: "d1", label: "x", date: "3rd March" }] }), "a day's date must be a date");
  ok("error" in cleanContent({ ...pure, rows: [{ ...pure.rows[0], crewId: "abc" }] }), "a person comes from the crew list");
  c = cleanContent({ ...pure, rows: [{ ...pure.rows[0], days: { d1: 1, gone: 1, d2: "" }, crewId: 7, name: "Typed" }] });
  ok(!("error" in c) && Object.keys(c.data.rows[0].days).join() === "d1" && c.data.rows[0].name === null, "unknown days dropped; a picked person keeps no typed name");
  ok(pliState(null, D) === "no" && pliState("2099-12-31", D) === "yes" && pliState("2099-03-02", D) === "expires", "PLI: none, covered, or lapses before the last day");
  const s = starterContent({ template: true, start: "2099-03-02", count: 3 });
  ok(s.days.length === 4 && s.days[0].date === null && s.days[1].label === "Travel / In" && s.days[3].date === "2099-03-04", "a new coster: paperwork day, then a day per date");
  ok(s.departments.map(d => d.name).join() === "Carpenters,Lighting,Sound,Video" && s.rows.length === 15 && s.notes.includes("£0.55 a mile"), "the template's departments, positions and travel note (55p a mile)");
  ok(starterContent({ template: false }).rows.length === 0, "or start blank");
  // The standard setup
  const tp = templateFrom({ ...cleanContent(pure).data, days: [...D, { id: "d3", label: "", date: "2099-03-04" }] });
  ok(tp.days.length === 3 && tp.days[0].dated === false && tp.days[1].label === "Travel / In" && tp.departments[1].code === "4020" && tp.departments[1].rows.length === 2, "a coster's layout as the standard setup (trailing blank days left off)");
  ok(!JSON.stringify(tp).includes("d1") && tp.departments[0].rows[0].rate === 355, "…with positions and rates but no days worked");
  const fromSetup = starterContent({ template: true, start: "2099-05-01", count: 3, setup: tp });
  ok(fromSetup.departments.map(d => d.name).join() === "Carpenters,Lighting" && fromSetup.departments[0].code === "4010" && fromSetup.rows.length === 4 && fromSetup.rows.filter(r => r.position === "Contingency").length === 2, "a new coster from a saved setup: its departments, codes and positions, each department ending in Contingency");
  ok(fromSetup.days.length === 4 && fromSetup.days[0].label === "Paperwork / Advance" && fromSetup.days[1].label === "Travel / In" && fromSetup.days[1].date === "2099-05-01" && fromSetup.days[3].label === "", "…and its day labels, on the new dates");
  ok(parseTemplate({ days: [], departments: [{ name: "", rows: [] }, { name: "LX", rows: [{ position: "Elec", rate: -1 }] }] }).departments.length === 1 && parseTemplate({}) === null, "a saved setup is checked when read back");
  const cp = copyContent(cleanContent(pure).data);
  ok(cp.days[1].id !== "d1" && costerTotals(cp).total === 1450 && contentKey(cp) !== contentKey(cleanContent(pure).data), "a copy has new ids and the same sums");

  // ── On the Hub ─────────────────────────────────────────────────────────────
  const [free, client, member, admin] = users;
  const memberPerms = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const m = await login(member.email), f = await login(free.email), cl = await login(client.email), a = await login(admin.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const anon = (path, init = {}) => fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) }, redirect: "manual" });
  let prod = null;
  const crewIds = [];
  const SETUP = "staffing_coster_setup";
  const setupBefore = await db.setting.findUnique({ where: { key: SETUP } });
  await db.setting.deleteMany({ where: { key: SETUP } });
  try {
    prod = await db.production.create({ data: { name: "Coster test show", type: "play", status: "planning", productionManager: "Pat PM", startDate: new Date("2099-03-02") } });
    await db.productionTeam.create({ data: { productionId: prod.id, userId: member.id } });
    const ann = await db.crew.create({ data: { name: "Ann Carpenter", discipline: "Carpenter", email: "ann@example.test", phone: "07700 900111", insuranceExpiry: new Date("2099-12-31") } });
    crewIds.push(ann.id);

    ok((await send(f, `/api/productions/${prod.id}/costers`, "POST", { name: "Get-in" })).status === 403, "a freelancer can't make a coster");
    ok((await send(cl, `/api/productions/${prod.id}/costers`, "POST", { name: "Get-in" })).status === 403, "nor can a client");
    ok((await send(m, `/api/productions/${prod.id}/costers`, "POST", { name: " " })).status === 400, "a coster needs a name");
    let r = await send(m, `/api/productions/${prod.id}/costers`, "POST", { name: "Get-in", from: "template", count: 4 });
    const id = (await json(r)).id;
    ok(r.status === 201, "a coster from the template");
    let g = await json(await m(`/api/costers/${id}`));
    ok(g.content.days.length === 5 && g.content.days[1].date === "2099-03-02", "its days start on the production's first day");
    ok(g.content.rows.length === 15 && g.status === "draft" && g.production.productionManager === "Pat PM", "the template's positions, as a draft");
    ok((await f(`/api/costers/${id}`)).status === 403 && (await cl(`/api/costers/${id}`)).status === 403, "freelancers and clients can't open it");

    // Fill it in: the carpenters and lighting, Ann picked from the crew list
    const [, d1, d2] = g.content.days;
    const carp = g.content.departments.find(d => d.name === "Carpenters"), lx = g.content.departments.find(d => d.name === "Lighting");
    const content = {
      days: g.content.days, notes: g.content.notes,
      departments: [{ ...carp, code: "4010" }, { ...lx, code: "4020" }],
      rows: [
        { id: "row1", deptId: carp.id, position: "Production Carpenter Lead", crewId: ann.id, rate: 355, days: { [d1.id]: 1, [d2.id]: 1 } },
        { id: "row2", deptId: carp.id, position: "Production Carpenter", name: "Someone TBC", rate: 355, days: { [d1.id]: 1 } },
        { id: "row3", deptId: lx.id, position: "Production Electrician", rate: 375, days: { [d1.id]: 1, [d2.id]: 0.5 } },
      ],
    };
    ok((await send(m, `/api/costers/${id}`, "PUT", { content: { ...content, rows: [{ ...content.rows[0], crewId: 99999999 }] } })).status === 400, "only people on the crew list");
    ok((await send(m, `/api/costers/${id}`, "PUT", { content: { ...content, rows: [{ ...content.rows[0], days: { [d1.id]: "x" } }] } })).status === 400, "bad days are refused");
    r = await send(m, `/api/costers/${id}`, "PUT", { content });
    g = await json(r);
    ok(r.status === 200 && g.totals.total === 1627.5 && g.content.rows.length === 3, "saved: £1,627.50 (Sound and Video taken off)");
    ok(g.crew[ann.id]?.name === "Ann Carpenter" && g.crew[ann.id].pli === "yes", "Ann's name and PLI come from the crew list");

    // A copy
    r = await send(m, `/api/productions/${prod.id}/costers`, "POST", { name: "Week 2", copyOf: id });
    const copyId = (await json(r)).id;
    const cg = await json(await m(`/api/costers/${copyId}`));
    ok(r.status === 201 && cg.totals.total === 1627.5 && cg.content.rows[0].id !== "row1", "copy a coster to start another");
    r = await send(m, `/api/productions/${prod.id}/costers`, "POST", { name: "Blank", from: "blank" });
    const blankId = (await json(r)).id;
    ok((await send(m, `/api/costers/${blankId}/send`, "POST", { route: "psg", approverId: admin.id })).status === 400, "nothing to sign off on an empty coster");
    const list = await json(await m(`/api/productions/${prod.id}/costers`));
    ok(list.costers.length === 3 && list.approvers.some(u => u.id === admin.id) && !list.approvers.some(u => u.id === free.id), "the list, and PSG staff to ask");

    // ── Route 1: the producer, by emailed link ────────────────────────────────
    ok((await send(m, `/api/costers/${id}/send`, "POST", { route: "client", name: "Pro Ducer", email: "nope" })).status === 400, "the producer needs an email");
    ok((await send(m, `/api/costers/${id}/send`, "POST", { route: "fax" })).status === 400, "send it one of the ways");
    r = await send(m, `/api/costers/${id}/send`, "POST", { route: "client", name: "Pro Ducer", email: "producer@example.test" });
    g = await json(r);
    ok(r.status === 200 && g.status === "sent" && g.route === "client" && g.link?.startsWith("/coster/"), "sent to the producer, with a private link");
    const link = g.link, token = link.split("/").pop();
    ok((await send(m, `/api/costers/${id}`, "PUT", { content })).status === 200, "saving the same content…");
    ok((await json(await m(`/api/costers/${id}`))).status === "sent", "…leaves it with the producer");
    r = await anon(`/api/coster-signoff/${token}`);
    let p = await json(r);
    ok(r.status === 200 && p.totals.total === 1627.5 && p.production.name === "Coster test show", "the producer sees the costs without logging in");
    const body = JSON.stringify(p);
    ok(p.content.rows.every(x => x.crewId === null) && p.content.rows[0].name === "Ann Carpenter" && !body.includes("ann@example.test") && !body.includes("07700"), "names only: no crew ids, emails or phones");
    ok((await anon(`/coster/${token}`)).status === 200, "the producer's page opens without a login");
    ok((await anon(`/api/coster-signoff/not-a-token`)).status === 404, "a made-up link finds nothing");
    ok((await send(m, `/api/costers/${id}/decide`, "POST", { decision: "approve" })).status === 409, "a producer's coster isn't signed off in the Hub by PSG");
    ok((await anon(`/api/coster-signoff/${token}`, { method: "POST", body: JSON.stringify({ decision: "approve" }) })).status === 400, "the producer types their name");
    ok((await anon(`/api/coster-signoff/${token}`, { method: "POST", body: JSON.stringify({ decision: "changes", name: "Pro" }) })).status === 400, "asking for changes says what");
    r = await anon(`/api/coster-signoff/${token}`, { method: "POST", body: JSON.stringify({ decision: "changes", name: "Pro Ducer", note: "Drop the second carpenter" }) });
    g = await json(await m(`/api/costers/${id}`));
    ok(r.status === 200 && g.status === "changes" && g.decisionNote === "Drop the second carpenter" && !g.link, "the producer asks for changes; the link stops");
    ok((await anon(`/api/coster-signoff/${token}`)).status === 404, "the old link no longer opens");
    let n = await db.notification.findFirst({ where: { userId: member.id, kind: "coster_decided" }, orderBy: { id: "desc" } });
    ok(n && n.title.includes("asked for changes") && n.link === `/productions/${prod.id}/costers/${id}`, "the person who made it is told");

    // Change it and send again; signed off
    const content2 = { ...content, rows: content.rows.filter(x => x.id !== "row2") };
    await send(m, `/api/costers/${id}`, "PUT", { content: content2 });
    g = await json(await send(m, `/api/costers/${id}/send`, "POST", { route: "client", name: "Pro Ducer", email: "producer@example.test" }));
    const token2 = g.link.split("/").pop();
    ok(token2 !== token, "sent again with a new link");
    r = await anon(`/api/coster-signoff/${token2}`, { method: "POST", body: JSON.stringify({ decision: "approve", name: "Pro Ducer", note: "Fine" }) });
    g = await json(await m(`/api/costers/${id}`));
    ok(r.status === 200 && g.status === "signed_off" && g.decidedBy === "Pro Ducer" && g.signedTotal === 1272.5, "the producer signs it off (£1,272.50)");
    let lines = await db.budgetLine.findMany({ where: { productionId: prod.id }, orderBy: { id: "asc" } });
    ok(lines.length === 2 && lines[0].department === "Carpenters" && lines[0].nominalCode === "4010" && lines[0].budgeted === 710, "Carpenters on the Budget as its own line, account 4010, £710");
    ok(lines[1].department === "Lighting" && lines[1].nominalCode === "4020" && lines[1].budgeted === 562.5 && lines[1].description === "Staffing: Get-in", "Lighting its own line, account 4020");
    ok(g.budgetLines.length === 2 && g.budgetLines.every(l => !l.missing), "the coster shows its budget lines");
    ok((await send(m, `/api/costers/${id}/send`, "POST", { route: "psg", approverId: admin.id })).status === 409, "a signed-off coster isn't sent again unchanged");
    ok((await anon(`/api/coster-signoff/${token2}`, { method: "POST", body: JSON.stringify({ decision: "approve", name: "Again" }) })).status === 404, "the link can't be used twice");

    // ── Route 2: someone at PSG ───────────────────────────────────────────────
    // Changing a signed-off coster puts it back to draft
    const content3 = { ...content2, rows: content2.rows.map(x => x.id === "row3" ? { ...x, rate: 400 } : x) };
    g = await json(await send(m, `/api/costers/${id}`, "PUT", { content: content3 }));
    ok(g.status === "draft", "changing a signed-off coster makes it a draft again");
    ok((await send(m, `/api/costers/${id}/send`, "POST", { route: "psg", approverId: free.id })).status === 400, "only PSG staff can be asked");
    g = await json(await send(m, `/api/costers/${id}/send`, "POST", { route: "psg", approverId: admin.id }));
    ok(g.status === "sent" && g.route === "psg" && g.approver?.id === admin.id && !g.link && !g.canDecide, "asked the admin; the member can't decide it");
    n = await db.notification.findFirst({ where: { userId: admin.id, kind: "coster_signoff" }, orderBy: { id: "desc" } });
    ok(!!n && n.link === `/productions/${prod.id}/costers/${id}`, "the admin is told in the Hub");
    ok((await send(m, `/api/costers/${id}/decide`, "POST", { decision: "approve" })).status === 403, "only the person asked (or an admin) signs it off");
    ok((await send(a, `/api/costers/${id}/decide`, "POST", { decision: "changes" })).status === 400, "changes need a note");
    ok((await json(await a(`/api/costers/${id}`))).canDecide === true, "the admin sees the sign-off buttons");
    r = await send(a, `/api/costers/${id}/decide`, "POST", { decision: "approve" });
    g = await json(r);
    ok(r.status === 200 && g.status === "signed_off" && g.signedTotal === 1310, "the admin signs it off (£1,310)");
    lines = await db.budgetLine.findMany({ where: { productionId: prod.id }, orderBy: { id: "asc" } });
    ok(lines.length === 2 && lines[1].budgeted === 600 && lines[0].budgeted === 710, "signing off again updates the same lines (Lighting now £600)");

    // ── Take back ─────────────────────────────────────────────────────────────
    await send(m, `/api/costers/${copyId}/send`, "POST", { route: "client", name: "Pro", email: "producer@example.test" });
    const copyToken = (await json(await m(`/api/costers/${copyId}`))).link.split("/").pop();
    g = await json(await send(m, `/api/costers/${copyId}/send`, "DELETE"));
    ok(g.status === "draft" && !g.link, "take it back before it's answered");
    ok((await anon(`/api/coster-signoff/${copyToken}`)).status === 404, "…and the producer's link stops");
    ok((await send(m, `/api/costers/${copyId}/send`, "DELETE")).status === 409, "nothing to take back on a draft");

    // ── Route 3: agreed outside the Hub ───────────────────────────────────────
    ok((await send(m, `/api/costers/${copyId}/signoff`, "POST", { agreedBy: "Pro Ducer" })).status === 403, "only admins, people who set up shows, or the named approver record an outside agreement (round 4)");
    ok((await send(a, `/api/costers/${copyId}/signoff`, "POST", { date: "2026-01-01" })).status === 400, "say who agreed it");
    ok((await send(a, `/api/costers/${copyId}/signoff`, "POST", { agreedBy: "Pro", date: "2099-01-01" })).status === 400, "it can't be agreed in the future");
    r = await send(a, `/api/costers/${copyId}/signoff`, "POST", { agreedBy: "Pro Ducer", date: "2026-12-01", note: "On the phone" });
    g = await json(r);
    ok(r.status === 200 && g.status === "signed_off" && g.route === "manual" && g.decidedBy === "Pro Ducer" && g.decisionNote.includes("On the phone") && g.decisionNote.includes("Recorded by"), "recorded as agreed outside the Hub, and who recorded it");
    ok(g.decidedAt.startsWith("2026-12-01"), "on the day it was agreed");
    lines = await db.budgetLine.findMany({ where: { productionId: prod.id } });
    ok(lines.length === 4 && lines.filter(l => l.description === "Staffing: Week 2").length === 2, "the second coster has budget lines of its own");
    ok((await send(a, `/api/costers/${copyId}/signoff`, "POST", { agreedBy: "Pro" })).status === 409, "already signed off");

    // ── The standard setup ───────────────────────────────────────────────────
    ok((await f("/api/coster-setup")).status === 403, "freelancers can't see the standard setup");
    let st = await json(await m("/api/coster-setup"));
    ok(st.original === true && st.canSave === false, "it starts as PSG's original; staff without the tick can't change it");
    ok((await send(m, `/api/costers/${id}/setup`, "POST")).status === 403, "staff without the tick can't save a coster as the standard setup");
    ok((await json(await m(`/api/costers/${id}`))).canSaveSetup === false && (await json(await a(`/api/costers/${id}`))).canSaveSetup === true, "only those who can see the button");
    ok((await send(a, `/api/costers/${blankId}/setup`, "POST")).status === 400, "an empty coster can't be the standard setup");
    r = await send(a, `/api/costers/${id}/setup`, "POST");
    const sj = await json(r);
    ok(r.status === 200 && sj.departments === 2 && sj.positions === 2, "an admin saves the Get-in coster as the standard setup");
    st = await json(await m("/api/coster-setup"));
    ok(st.original === false && st.savedBy && st.from.startsWith("Get-in"), "staff see who saved it and from where");
    ok(st.setup.days.map(d => d.label).join("|") === "Paperwork / Advance|Travel / In|In" && sj.withDays === false, "by default only its departments, positions and rates go in: the standard keeps its own days");
    {
      const own = (await json(await a(`/api/costers/${id}`))).content.days.map(d => d.label);
      while (own.length && !own[own.length - 1]) own.pop();
      r = await send(a, `/api/costers/${id}/setup`, "POST", { withDays: true });
      const st2 = await json(await m("/api/coster-setup"));
      ok(r.status === 200 && (await json(r)).withDays === true && st2.setup.days.map(d => d.label).join("|") === own.join("|"), "asked to, its day labels go in too");
      await send(a, `/api/costers/${id}/setup`, "POST");
    }
    r = await send(m, `/api/productions/${prod.id}/costers`, "POST", { name: "From the setup", from: "template", count: 2 });
    g = await json(await m(`/api/costers/${(await json(r)).id}`));
    ok(g.content.departments.map(d => `${d.name}:${d.code}`).join() === "Carpenters:4010,Lighting:4020" && g.content.rows.length === 4 && g.content.rows.filter(x => x.position === "Contingency").length === 2 && g.content.rows.every(x => !x.crewId && !Object.keys(x.days).length), "new costers start from it, without people or days worked");
    ok(g.content.rows.find(x => x.position === "Production Electrician").rate === 400, "…at its rates");
    ok((await send(m, "/api/coster-setup", "DELETE")).status === 403, "staff without the tick can't reset it");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions"], allProductions: false, editProductions: true }) } });
    const m2 = await login(member.email);
    st = await json(await send(m2, "/api/coster-setup", "DELETE"));
    ok(st.original === true, "ticked staff can go back to PSG's original");
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });

    // ── Delete ────────────────────────────────────────────────────────────────
    ok((await send(f, `/api/costers/${blankId}`, "DELETE")).status === 403, "a freelancer can't delete one");
    ok((await send(m, `/api/costers/${copyId}`, "DELETE")).status === 200 && !(await db.staffingCoster.findUnique({ where: { id: copyId } })), "delete a coster");
    ok((await db.budgetLine.count({ where: { productionId: prod.id } })) === 4, "its budget lines stay (spend may be on them)");
  } finally {
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
    await db.setting.deleteMany({ where: { key: SETUP } });
    if (setupBefore) await db.setting.create({ data: { key: SETUP, value: setupBefore.value } });
    if (prod) {
      await db.notification.deleteMany({ where: { kind: { in: ["coster_signoff", "coster_decided"] }, userId: { in: users.map(u => u.id) } } });
      await db.production.delete({ where: { id: prod.id } }).catch(() => {});
    }
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
