import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { budgetStatus, linesTotal, remindTitle, showOrder } from "../lib/staffShowsCore.ts";

// PSG Hub phone app, stage 6 (9 Dec 2026): PMs and their shows. The shows list (only shows they can see, with
// how each budget stands), a show's home, the budget by department, Raise a PO (to Finance, and on the line as
// spend), Add spend through the Hub's own route (and replayed after no signal), schedule and call sheets,
// crew (app access asked, given), and H&S read-and-sign reminders (sent once, held back on a second tap).
// Own test data (example.test), removed at the end. No email is configured locally, so nothing is sent.
export default () => run("app-shows-pm", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // its own address for the phone sign-in limit (30 per 15 minutes): CI runs the whole suite from one
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(budgetStatus(1000, 950).level === 90 && budgetStatus(1000, 950).words === "Nearly spent: £50 left", "95% spent: nearly spent, with what's left");
  ok(budgetStatus(1000, 1200).level === 100 && budgetStatus(1000, 1200).words === "£200 over" && budgetStatus(1000, 1200).pct === 120, "over the allocation: how much over");
  ok(budgetStatus(1000, 100).words === "£900 left" && budgetStatus(0, 0).words === "No budget yet" && budgetStatus(0, 0).pct === null, "fine, or no budget yet");
  const order = [{ status: "closed", start: "2026-01-01", name: "C" }, { status: "planning", start: "2027-03-01", name: "P2" }, { status: "planning", start: "2027-01-01", name: "P1" }, { status: "in-production", start: null, name: "I" }].sort(showOrder).map(x => x.name).join(",");
  ok(order === "I,P1,P2,C", "shows in production first, then planning by start date, closed last");
  ok(linesTotal([{ quantity: 2, unitCost: 40 }, { quantity: 3, unitCost: 0.15 }]) === 80.45 && remindTitle("Risk assessment", "Show") === "Please read and sign: Risk assessment (Show)", "PO totals in pence; the reminder's wording");

  const admin = users.find(u => u.role === "admin");
  const tag = crypto.randomBytes(4).toString("hex");
  const emails = ["pat", "sam", "cal", "bob"].map(x => `app-shows-${x}-${tag}@example.test`);
  const made = { users: [], crew: [], shows: [], plans: [], suppliers: [] };
  let poNumber = null;
  try {
    const user = (email, name, role, modules, allProductions = false) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules, allProductions }) } });
    const pat = await user(emails[0], "ZZ Shows Pat", "member", ["productions", "crew", "tasks"]);
    const sam = await user(emails[1], "ZZ Shows Sam", "member", ["tasks"]);
    const calU = await user(emails[2], "ZZ Shows Cal", "freelancer", []);
    const bobU = await user(emails[3], "ZZ Shows Bob", "crew", []);
    made.users.push(pat.id, sam.id, calU.id, bobU.id);
    const ann = await db.crew.create({ data: { name: `ZZ Shows Ann ${tag}`, discipline: "Carpenter", phone: "07700 900123", worksFor: "psg", workerType: "freelancer" } });
    const cal = await db.crew.create({ data: { name: `ZZ Shows Cal ${tag}`, discipline: "LX", worksFor: "psg", workerType: "freelancer", userId: calU.id } });
    const bob = await db.crew.create({ data: { name: `ZZ Shows Bob ${tag}`, discipline: "Sound", worksFor: "psg", workerType: "crew", userId: bobU.id } });
    const dan = await db.crew.create({ data: { name: `ZZ Shows Dan ${tag}`, discipline: "Stage", worksFor: "psg", workerType: "freelancer" } }); // no login
    made.crew.push(ann.id, cal.id, bob.id, dan.id);

    // Pat's show (on its team) and one Pat isn't on
    const show = await db.production.create({ data: { name: `ZZ Shows Musical ${tag}`, type: "musical", status: "in-production", startDate: new Date(`${iso(-2)}T00:00:00Z`), endDate: new Date(`${iso(20)}T00:00:00Z`), venue: "ZZ Playhouse" } });
    const other = await db.production.create({ data: { name: `ZZ Shows Other ${tag}`, type: "play", status: "planning", startDate: new Date(`${iso(40)}T00:00:00Z`) } });
    made.shows.push(show.id, other.id);
    await db.productionTeam.create({ data: { productionId: show.id, userId: pat.id } });
    const set = await db.budgetLine.create({ data: { productionId: show.id, department: "Set", description: "Build", budgeted: 1000 } });
    await db.budgetLine.create({ data: { productionId: show.id, department: "Wardrobe", description: "Costumes", budgeted: 500 } });
    await db.expense.create({ data: { budgetLineId: set.id, description: "Steel", committed: 950, spent: 1140, supplier: "ZZ Steel" } });
    const otherLine = await db.budgetLine.create({ data: { productionId: other.id, department: "Set", description: "Other build", budgeted: 100 } });
    await db.event.create({ data: { productionId: show.id, title: "Get-in", type: "get-in", startAt: new Date(`${iso(1)}T08:00:00Z`), endAt: new Date(`${iso(1)}T18:00:00Z`), location: "Stage door" } });
    // A production schedule (13 Dec 2026: the phone reads these instead of call sheets): 2 carps on at 08:00, 1 off at 13:00, end 18:00
    const psched = await db.productionSchedule.create({ data: { productionId: show.id, name: "Get-in", venue: "ZZ Theatre", columns: JSON.stringify([{ id: "c1", group: "Production Staff", label: "Carp" }, { id: "c2", group: "Venue Staff", label: "Stage" }]),
      days: { create: [
        { date: new Date(`${iso(1)}T00:00:00Z`), rows: JSON.stringify([{ id: "r1", time: "08:00", action: "Get-in", counts: { c1: 2 }, note: "" }, { id: "r2", time: "13:00", action: "Lunch", counts: { c1: -1 }, note: "One carp off" }, { id: "r3", time: "18:00", action: "End", counts: {}, note: "" }]) },
        { date: new Date(`${iso(2)}T00:00:00Z`), noCalls: true },
      ] } } });
    await db.productionCrew.create({ data: { productionId: show.id, crewId: ann.id, role: "Head carpenter" } });
    const plan = await db.crewPlan.create({ data: { name: `ZZ Shows booking ${tag}`, status: "confirmed", productionId: show.id, pmId: pat.id, content: JSON.stringify({ days: [{ id: "d1", date: iso(1), label: "Get-in" }], roles: [{ id: "r1", role: "Carpenter", type: "freelancer", kit: null }], cells: { "r1:d1": { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null } } }) } });
    made.plans.push(plan.id);
    await db.showCrewAccess.create({ data: { productionId: show.id, crewId: cal.id, status: "asked" } });
    await db.showCrewAccess.create({ data: { productionId: show.id, crewId: bob.id, status: "given" } });
    await db.showCrewAccess.create({ data: { productionId: show.id, crewId: dan.id, status: "given", source: "by_hand" } });
    const ra = await db.hSDocument.create({ data: { productionId: show.id, name: `ZZ Risk assessment ${tag}`, mime: "application/pdf", data: "", crewSign: true } });
    await db.hSDocument.create({ data: { productionId: show.id, name: "ZZ Not for crew", mime: "application/pdf", data: "", crewSign: false } });
    const sup = await db.supplier.create({ data: { name: `ZZ Shows Timber ${tag}`, contactName: `Marka Burnettz ${tag}` } });
    made.suppliers.push(sup.id);

    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const p = await phone(emails[0], "357911"), s = await phone(emails[1], "357912"), b = await phone(emails[3], "357913");

    // ── Shows list and home ───────────────────────────────────────────────
    const list = await json(await p("/api/staff-app/shows"));
    const row = list.shows?.find(x => x.id === show.id);
    ok(row?.mine && row.budget?.level === 0 && row.budget.allocation === 1500 && row.budget.words === "£550 left" && row.next?.title === "Get-in" && !list.shows.some(x => x.id === other.id), "Shows: Pat's show with how the whole budget stands (£550 left) and the get-in next; not a show Pat isn't on");
    const home = await json(await p(`/api/staff-app/shows/${show.id}`));
    ok(home.statusLabel === "In Production" && home.team?.includes("ZZ Shows Pat") && home.budget?.warnings.some(w => w.label === "Set: Build" && w.level === 90), "show home: status, team, and the Set line nearly spent");
    ok(home.schedules?.next?.name === "Get-in" && home.schedules.next.date === iso(1) && home.schedules.next.sent === false && home.crew?.asks === 1 && home.crew.people === 1 && home.crew.bookings === 1 && home.hs?.toSign === 1 && home.hs.waiting === 2, "…next production schedule not sent, one app access to answer, two crew still to sign");
    ok((await p(`/api/staff-app/shows/${other.id}`)).status === 403, "a show Pat isn't on: refused");
    ok((await s("/api/staff-app/shows")).status === 403 && (await b("/api/staff-app/shows")).status === 403, "no Productions area, or a crew login: refused");

    // ── Budget and Raise a PO ─────────────────────────────────────────────
    let bud = await json(await p(`/api/staff-app/shows/${show.id}/budget`));
    const setLine = bud.departments?.find(d => d.name === "Set")?.lines[0];
    ok(bud.totals?.net === 950 && setLine?.spend[0]?.description === "Steel" && setLine.spend[0].gross === 1140 && bud.departments.length === 2, "budget by department, each line's spend (net and gross)");
    ok((await p(`/api/staff-app/shows/${show.id}/po`, { lineId: otherLine.id, supplierName: "x", lines: [{ description: "x", quantity: 1, unitCost: 1 }] })).status === 400, "a PO on another show's line: refused");
    ok((await p(`/api/staff-app/shows/${show.id}/po`, { lineId: set.id, lines: [{ description: "x", quantity: 1, unitCost: 1 }] })).status === 400, "…or with no supplier");
    let r = await p(`/api/staff-app/shows/${show.id}/po`, { lineId: set.id, supplierId: sup.id, notes: "For the truss", lines: [{ description: "Ply sheets", quantity: 2, unitCost: 40 }] });
    const po = (await json(r)).po;
    poNumber = po?.number ?? null;
    const dbPo = po ? await db.purchaseOrder.findUnique({ where: { id: po.id }, select: { status: true, productionId: true, raisedById: true, notes: true } }) : null;
    ok(r.status === 201 && po.total === 80 && dbPo?.status === "awaiting_approval" && dbPo.productionId === show.id && dbPo.raisedById === pat.id && dbPo.notes.includes("Set: Build"), "Raise a PO: £80 on the show, raised by Pat, waiting for Finance");
    ok(!!poNumber && !!(await db.notification.findFirst({ where: { kind: "po_approval", title: { contains: poNumber } } })), "…Finance are told");
    bud = await json(await p(`/api/staff-app/shows/${show.id}/budget`));
    const after = bud.departments.find(d => d.name === "Set").lines[0];
    ok(after.net === 1030 && after.level === 100 && after.spend.some(x => x.poNumber === poNumber && x.net === 80) && bud.pos.some(x => x.number === poNumber && x.statusLabel), "…it's on the line as spend with the PO number (now over), and listed with the show's POs");

    // Add spend through the Hub's own route, and the same kept with no signal and replayed once
    r = await p(`/api/budget-lines/${set.id}/expenses`, { description: "Screws", committed: 12.5, spent: 15, phase: "running" });
    ok(r.status === 201, "Add spend from the phone (the Hub's own route)");
    const key = `zzshows-${tag}`;
    const sync = () => p("/api/app/v1/sync", { key, method: "POST", path: `/api/budget-lines/${set.id}/expenses`, json: { description: "Tape", committed: 5 } });
    const a1 = await json(await sync()), a2 = await json(await sync());
    ok(a1.status === 201 && a2.replayed === true && (await db.expense.count({ where: { budgetLineId: set.id, description: "Tape" } })) === 1, "spend kept with no signal is added later, once");
    ok((await json(await p(`/api/staff-app/suppliers?q=${encodeURIComponent(`Shows Timber ${tag}`)}`))).suppliers?.[0]?.id === sup.id, "supplier search for Raise a PO");
    const findSup = async q => ((await json(await p(`/api/staff-app/suppliers?q=${encodeURIComponent(q)}`))).suppliers ?? []).map(x => x.id);
    ok((await findSup(`Marka Burnettz ${tag}`)).includes(sup.id) && (await findSup(`burnettz ${tag} marka`)).includes(sup.id) && (await findSup(`timber ${tag}`)).includes(sup.id), "supplier search finds the contact's name too, any order, any case");
    ok(!(await findSup(`Marka Nobodyz ${tag}`)).includes(sup.id), "supplier search: every word must match");

    // ── Schedule and production schedules ─────────────────────────────────
    const sc = await json(await p(`/api/staff-app/shows/${show.id}/schedule`));
    ok(sc.events?.some(e => e.title === "Get-in") && sc.schedulesShown && sc.schedules?.length === 1 && sc.schedules[0].first === iso(1) && sc.schedules[0].last === iso(2) && sc.schedules[0].days === 2 && sc.schedules[0].version === 1 && !sc.schedules[0].sentAt, "schedule and production schedules");
    const one = await json(await p(`/api/staff-app/shows/${show.id}/production-schedules/${psched.id}`));
    const d1 = one.days?.[0];
    ok(one.show === show.name && d1?.rows.length === 3 && d1.totals?.peak === 2 && d1.totals.hours === 15 && d1.totals.start === "08:00" && d1.totals.end === "18:00" && d1.totals.roles.length === 1 && d1.totals.roles[0].id === "c1", "one schedule with the day's people on (2) and hours (2×5 + 1×5 = 15)");
    ok(one.days[1].noCalls && one.days[1].totals === null, "a no-calls day has no totals");
    ok((await p(`/api/staff-app/shows/${other.id}/production-schedules/${psched.id}`)).status !== 200, "a schedule only opens under its own show");
    const rec = await json(await p(`/api/production-schedules/${psched.id}/send`));
    ok(rec.version === 1 && rec.people?.some(x => x.name.startsWith(ann.name) && !x.hasEmail), "who it can go to from the phone (Ann has no email, so she can't be ticked)");

    // ── Crew ──────────────────────────────────────────────────────────────
    let cr = await json(await p(`/api/staff-app/shows/${show.id}/crew`));
    ok(cr.people?.[0]?.phone === "07700 900123" && cr.people[0].role === "Head carpenter" && cr.bookings?.[0]?.open === 2 && cr.app?.asked.some(c => c.id === cal.id) && cr.app.open, "crew list with phone, the crew booking with places to fill, Cal asking for the app");
    r = await p(`/api/productions/${show.id}/crew-app`, { crewId: cal.id, status: "given" });
    cr = await json(await p(`/api/staff-app/shows/${show.id}/crew`));
    ok(r.status === 200 && !cr.app.asked.length && cr.app.given.some(c => c.id === cal.id) && !!(await db.notification.findFirst({ where: { userId: calU.id, kind: "crew_booking" } })), "Pat gives Cal access from the phone, and Cal is told");

    // ── H&S: remind the ones who haven't signed ───────────────────────────
    await db.hSDocumentSign.create({ data: { hsDocumentId: ra.id, version: 1, crewId: bob.id, name: bob.name } });
    let hs = await json(await p(`/api/staff-app/shows/${show.id}/hs`));
    const doc = hs.docs?.find(x => x.id === ra.id);
    ok(doc?.signed.some(x => x.name === bob.name) && doc.waiting.includes(cal.name) && doc.waiting.includes(dan.name) && !doc.waiting.includes(bob.name), "who has signed the risk assessment and who hasn't");
    r = await p(`/api/staff-app/shows/${show.id}/hs`, { docId: ra.id });
    const rem = await json(r);
    const note = await db.notification.findFirst({ where: { userId: calU.id, title: remindTitle(ra.name, show.name) } });
    ok(r.status === 200 && rem.sent === 1 && rem.noApp?.includes(dan.name) && !!note && !(await db.notification.count({ where: { userId: bobU.id, title: remindTitle(ra.name, show.name) } })), "remind: Cal is reminded, Bob (signed) isn't, Dan has no app");
    const again = await json(await p(`/api/staff-app/shows/${show.id}/hs`, {}));
    ok(again.sent === 0 && again.held === 1, "a second tap within 12 hours doesn't remind again");
    ok((await s(`/api/staff-app/shows/${show.id}/hs`, {})).status === 403, "someone without Productions can't remind");
    hs = await json(await p(`/api/staff-app/shows/${show.id}/hs`));
    ok(hs.toolbox?.count === 0 && hs.docs.length === 2, "the toolbox talk count, and all the show's documents listed");
  } finally {
    await db.purchaseOrder.deleteMany({ where: { productionId: { in: made.shows } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.production.deleteMany({ where: { id: { in: made.shows } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: made.suppliers } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { contains: tag } }, { body: { contains: tag } }, ...(poNumber ? [{ title: { contains: poNumber } }] : [])] } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
