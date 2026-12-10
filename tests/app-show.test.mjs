import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { accessEndsOn, accessOpen, getOutOf, readSignature, stopNow } from "../lib/showCrewCore.ts";

// PSG Hub phone app, stage 4 (9 Dec 2026): freelancers on a show. A freelancer who accepts a place on a
// show's crew booking is asked about (the PM gives access or says not this time); access ends a week after
// the get-out. In the app: venue info with only the venue documents the office chose, the CDM toolbox talk,
// H&S documents signed once per version (a new version asks again), task lists shared with crew (ticks keep
// who and when), and incident reports. Own test data (example.test), removed at the end. No email (a near miss
// isn't emailed).
export default () => run("app-show", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // its own address for the phone sign-in limit (30 per 15 minutes): CI runs the whole suite from one
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(getOutOf({ endDate: "2099-05-01T00:00:00Z", tourStops: [{ endDate: "2099-06-10T00:00:00Z" }, { endDate: null }] }) === "2099-06-10" && getOutOf({ endDate: null, tourStops: [] }) === null, "get-out: the latest end date of the show and its tour stops");
  ok(accessEndsOn("2099-06-10") === "2099-06-17" && accessEndsOn(null) === null, "access ends a week after the get-out");
  ok(accessOpen("given", "2099-06-17", "2099-06-17") && !accessOpen("given", "2099-06-17", "2099-06-18") && !accessOpen("asked", null, "2099-01-01") && accessOpen("given", null, "2099-01-01"), "open only when given and not past the end");
  const stops = [{ id: 1, startDate: "2099-01-01", endDate: "2099-01-05" }, { id: 2, loadInDate: "2099-01-09", startDate: "2099-01-10", endDate: "2099-01-14" }];
  ok(stopNow(stops, "2099-01-03").id === 1 && stopNow(stops, "2099-01-09").id === 2 && stopNow(stops, "2099-01-07").id === 2 && stopNow(stops, "2099-02-01").id === 2, "tour: the venue on now (from the get-in), else the next, else the last");
  ok(!!readSignature("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=") && !!readSignature("data:image/png;base64,AAAA") && !readSignature("hello") && !readSignature("data:text/html;base64,AAAA"), "a signature must be a picture");

  const admin = users.find(u => u.role === "admin"), member = users.find(u => u.role === "member");
  const a = await login(admin.email), m = await login(member.email);
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `app-show-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [], prods: [], venues: [] };
  try {
    const u = await db.user.create({ data: { email, name: "ZZ Show Ann", role: "crew", passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false, entityIds: [] }) } });
    made.users.push(u.id);
    const ann = await db.crew.create({ data: { name: "ZZ Show Ann", email, discipline: "Carpenter", worksFor: "psg", workerType: "freelancer", userId: u.id } });
    const bob = await db.crew.create({ data: { name: "ZZ Show Bob", discipline: "LX", worksFor: "psg", workerType: "freelancer" } });
    made.crew.push(ann.id, bob.id);
    const venue = await db.venue.create({
      data: {
        name: `ZZ Show Theatre ${tag}`, type: "theatre", address: "1 Test Street", city: "Testville", postcode: "TE1 1ST", phone: "01234 000000",
        detail: { create: { stageDoorAddress: "Back Lane", stageWidthMm: 9500, stageDepthMm: 8000, firstAid: "Box at stage door", fireExits: "Both sides of stage" } },
        dropOff: { create: { loadingAddress: "Dock Road", parkingNotes: "Two vans in the yard", heightLimitMm: 4200 } },
        contacts: { create: [{ name: "ZZ Venue Tech", role: "Technical manager", phone: "07000 000001" }] },
        documents: { create: [{ name: "ground-plan.pdf", mime: "application/pdf", file: Buffer.from("%PDF-1.4 plan").toString("base64"), kind: "ground_plan" }, { name: "private.pdf", mime: "application/pdf", file: Buffer.from("%PDF-1.4 private").toString("base64") }] },
      },
      include: { documents: true },
    });
    made.venues.push(venue.id);
    const [plan1, secret] = venue.documents;
    const prod = await db.production.create({ data: { name: `ZZ App show ${tag}`, type: "play", venueId: venue.id, startDate: new Date(`${iso(-2)}T00:00:00Z`), endDate: new Date(`${iso(3)}T00:00:00Z`), status: "in_production" } });
    made.prods.push(prod.id);
    const pid = prod.id;
    const pc = { days: [{ id: "s1", date: iso(0), label: "Get-in" }], roles: [{ id: "sr", role: "Carpenter", type: "crew", kit: null }], cells: { "sr:s1": { count: 2, call: null, end: null, split: null, notes: null, kit: null } } };
    const plan = await db.crewPlan.create({ data: { name: `ZZ App show crew ${tag}`, status: "confirmed", productionId: pid, pmId: admin.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const tok = `zzappshow${tag}abcdefghijklmnop`;
    await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "sr", crewId: ann.id, dayIds: JSON.stringify(["s1"]), status: "confirmed", toldAt: new Date(), token: tok } });

    // Signed in on the phone
    await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:135791`), expiresAt: new Date(Date.now() + 600_000) } });
    const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code: "135791", app: "psg", deviceName: "Test phone", platform: "ios" }) }));
    const call = (path, body) => fetch(BASE + path, { method: body ? "POST" : "GET", redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const show = () => call(`/api/crew-app/shows/${pid}`);

    ok((await json(await call("/api/crew-app/shows"))).shows?.length === 0 && (await show()).status === 404, "before access: no shows, and the show is hidden");

    // ── Accepting a place asks the PM ─────────────────────────────────────
    let r = await fetch(`${BASE}/api/crew-booking/${tok}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "accepted" }) });
    const asked = await db.showCrewAccess.findUnique({ where: { productionId_crewId: { productionId: pid, crewId: ann.id } } });
    const note = await db.notification.findFirst({ where: { userId: admin.id, kind: "show_access_ask" }, orderBy: { id: "desc" } });
    ok(r.status === 200 && asked?.status === "asked" && asked.source === "booking" && note?.title.includes("ZZ Show Ann"), "a freelancer accepts: the PM is asked to give access");
    ok((await show()).status === 404, "…and still can't see it until the PM says yes");
    let pm = await json(await a(`/api/productions/${pid}/crew-app`));
    ok(pm.rows?.some(x => x.crew.id === ann.id && x.status === "asked") && pm.endsOn === iso(10), "the PM sees the ask, and when access would end");
    ok((await m(`/api/productions/${pid}/crew-app`)).status === 403, "someone off the show's team can't see the list");
    ok((await a(`/api/productions/${pid}/crew-app`, { method: "POST", body: JSON.stringify({ crewId: bob.id, status: "given", byHand: true }) })).status === 400, "adding someone with no app login is refused");
    r = await a(`/api/productions/${pid}/crew-app`, { method: "POST", body: JSON.stringify({ crewId: ann.id, status: "given" }) });
    let shows = (await json(await call("/api/crew-app/shows"))).shows;
    ok(r.status === 200 && shows?.length === 1 && shows[0].id === pid && shows[0].endsOn === iso(10) && shows[0].toDo === 1, "given: the show is in their app (one thing to do: the toolbox talk)");

    // ── Venue info: only the documents the office chose ──────────────────
    let d = await json(await show());
    const ven = d.venues?.[0];
    ok(ven?.name.startsWith("ZZ Show Theatre") && ven.stageDoor === "Back Lane" && ven.access.some(p => p.label === "Height limit" && p.value === "4.2 m") && ven.technical.some(p => p.value === "9.5 m × 8 m") && ven.emergency.some(p => p.label === "First aid") && ven.contacts[0]?.phone === "07000 000001" && ven.parking === "Two vans in the yard", "venue info: address, stage door, getting in, stage sizes, emergency, contacts, parking");
    ok(ven.documents.length === 0, "venue documents: none until the office chooses");
    await a(`/api/productions/${pid}/crew-app`, { method: "POST", body: JSON.stringify({ venueDocId: plan1.id, chosen: true }) });
    d = await json(await show());
    r = await call(`/api/crew-app/shows/${pid}/file?venueDoc=${plan1.id}`);
    ok(d.venues[0].documents.length === 1 && d.venues[0].documents[0].id === plan1.id && r.status === 200 && (await r.text()).includes("plan"), "a chosen venue document shows and opens");
    ok((await call(`/api/crew-app/shows/${pid}/file?venueDoc=${secret.id}`)).status === 404, "one not chosen won't open");

    // ── H&S documents: read and sign, once per version ───────────────────
    const doc = await db.hSDocument.create({ data: { productionId: pid, name: "ZZ RAMS.pdf", mime: "application/pdf", data: Buffer.from("%PDF-1.4 rams v1").toString("base64") } });
    ok((await json(await show())).documents.length === 0 && (await call(`/api/crew-app/shows/${pid}/file?hs=${doc.id}`)).status === 404, "an H&S document not ticked for crew isn't shown");
    r = await a(`/api/productions/${pid}/crew-app/signs`, { method: "PATCH", body: JSON.stringify({ docId: doc.id, crewSign: true }) });
    d = await json(await show());
    ok(r.status === 200 && d.documents.length === 1 && !d.documents[0].signedAt && d.documents[0].version === 1, "ticked: it's there to sign");
    ok((await call(`/api/crew-app/shows/${pid}/file?hs=${doc.id}`)).status === 200, "…and opens");
    ok((await call(`/api/crew-app/shows/${pid}`, { do: "sign", docId: doc.id, version: 2 })).status === 409, "signing a version that isn't the latest is refused");
    r = await call(`/api/crew-app/shows/${pid}`, { do: "sign", docId: doc.id, version: 1 });
    let signs = (await json(await a(`/api/productions/${pid}/crew-app/signs`))).docs.find(x => x.id === doc.id);
    ok(r.status === 200 && signs.signed.length === 1 && signs.signed[0].name === "ZZ Show Ann" && signs.waiting.length === 0, "signed: the PM sees who, and nobody's waiting");
    const fd = new FormData();
    fd.append("file", new Blob([Buffer.from("%PDF-1.4 rams v2")], { type: "application/pdf" }), "ZZ RAMS v2.pdf");
    r = await fetch(`${BASE}/api/hs-documents/${doc.id}`, { method: "PUT", body: fd, headers: { cookie: a.cookie } });
    d = await json(await show());
    signs = (await json(await a(`/api/productions/${pid}/crew-app/signs`))).docs.find(x => x.id === doc.id);
    ok(r.status === 200 && d.documents[0].version === 2 && !d.documents[0].signedAt && d.documents[0].signedOlder && signs.waiting.includes("ZZ Show Ann"), "a new version asks them again; the PM sees they haven't signed it");

    // ── The CDM toolbox talk ──────────────────────────────────────────────
    const sig = "data:image/svg+xml;base64," + Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><path d='M1,1 L9,9'/></svg>").toString("base64");
    ok((await call(`/api/crew-app/shows/${pid}`, { do: "toolbox", agreedBriefing: true, agreedSafety: true })).status === 400, "toolbox talk: a signature is needed");
    ok((await call(`/api/crew-app/shows/${pid}`, { do: "toolbox", signature: sig, agreedBriefing: true })).status === 400, "…and both ticks");
    const tb = { do: "toolbox", signature: sig, agreedBriefing: true, agreedSafety: true, position: "Carpenter", signeeDate: iso(0) };
    r = await call(`/api/crew-app/shows/${pid}`, tb);
    await call(`/api/crew-app/shows/${pid}`, tb);
    const talks = await db.toolboxTalkSignature.findMany({ where: { productionId: pid } });
    ok(r.status === 200 && talks.length === 1 && talks[0].crewId === ann.id && talks[0].signeeName === "ZZ Show Ann" && talks[0].venueName?.startsWith("ZZ Show Theatre"), "signed in the app: with the QR sign-offs, as them, once a day");
    ok(!!(await json(await show())).toolbox.signedAt, "…and shown as signed");

    // ── Task lists shared with crew ───────────────────────────────────────
    const list = await db.taskList.create({ data: { productionId: pid, name: "ZZ Get-in" } });
    const task = await db.task.create({ data: { productionId: pid, taskListId: list.id, title: "ZZ Sweep the stage" } });
    ok((await json(await show())).lists.length === 0, "a list not shared with crew isn't shown");
    r = await a(`/api/task-lists/${list.id}`, { method: "PUT", body: JSON.stringify({ sharedWithCrew: true }) });
    d = await json(await show());
    ok(r.status === 200 && d.lists[0]?.tasks[0]?.title === "ZZ Sweep the stage" && (await db.taskList.findUnique({ where: { id: list.id } })).name === "ZZ Get-in", "shared: the list shows (and its name is kept)");
    const tick = { key: `zztick${tag}`, method: "POST", path: `/api/crew-app/shows/${pid}`, json: { do: "task", taskId: task.id, done: true } };
    d = await json(await call("/api/app/v1/sync", tick));
    let t = await db.task.findUnique({ where: { id: task.id } });
    ok(d.status === 200 && t.status === "done" && t.doneByName === "ZZ Show Ann" && t.doneByCrewId === ann.id && !!t.doneAt, "ticked done (sent later through the queue): who and when are kept");
    await call(`/api/crew-app/shows/${pid}`, { do: "task", taskId: task.id, done: false });
    t = await db.task.findUnique({ where: { id: task.id } });
    ok(t.status === "todo" && !t.doneByName, "un-ticked");

    // ── Report an incident ────────────────────────────────────────────────
    r = await call(`/api/crew-app/shows/${pid}`, { do: "incident", kind: "near_miss", occurredAt: new Date(Date.now() - 3600e3).toISOString(), description: "ZZ A brace fell over in the wings" });
    d = await json(r);
    const inc = await db.incident.findFirst({ where: { productionId: pid } });
    ok(r.status === 201 && /^INC-/.test(d.ref ?? "") && inc?.reporterName === "ZZ Show Ann" && inc.reportedById === u.id && !inc.viaQr, "an incident reported from the app: on the show, as them");

    // ── Access ends ───────────────────────────────────────────────────────
    await db.production.update({ where: { id: pid }, data: { endDate: new Date(`${iso(-8)}T00:00:00Z`) } });
    ok((await json(await call("/api/crew-app/shows"))).shows.length === 0 && (await show()).status === 404 && (await call(`/api/crew-app/shows/${pid}`, { do: "task", taskId: task.id, done: true })).status === 404, "more than a week after the get-out: gone from the app");
    await db.production.update({ where: { id: pid }, data: { endDate: new Date(`${iso(3)}T00:00:00Z`) } });
    await a(`/api/productions/${pid}/crew-app`, { method: "POST", body: JSON.stringify({ crewId: ann.id, status: "removed" }) });
    ok((await show()).status === 404, "taken away by the PM: gone");
    ok([401, 307].includes((await fetch(`${BASE}/api/crew-app/shows`, { redirect: "manual" })).status), "the app list needs a sign-in");
  } finally {
    await db.production.deleteMany({ where: { id: { in: made.prods } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.venue.deleteMany({ where: { id: { in: made.venues } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
