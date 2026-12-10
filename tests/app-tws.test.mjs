import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { parseScan, partLabelUrl, checkLines, preUseState, failedNote, fromFailedCheck } from "../lib/twsAppCore.ts";

// TWS Hub phone app, stage 8 (9 Dec 2026). Everyone clocks themselves in (freelancers on a build too; their
// time isn't costed, their pay is the days confirmed), Who's in, scanning a scenery label's QR, operator
// pre-use machine checks (a fail takes it out of use until a pass), builds with their 11 stages, and a build
// lead confirming their own department's days (a freelancer lead too). Own test data (example.test), removed
// at the end.
export default () => run("app-tws", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");

  // ── Rules ───────────────────────────────────────────────────────────────
  const url = partLabelUrl("https://hub.example.test/", "tws", 12, 345);
  ok(url === "https://hub.example.test/spaces/tws/jobs/12/stage/packaged#part-345", "a scenery label's QR holds the piece's Packaged page");
  const sp = parseScan(url), st = parseScan("https://hub.example.test/spaces/tws/pieces/9");
  ok(sp?.kind === "part" && sp.slug === "tws" && sp.jobId === 12 && sp.partId === 345 && st?.kind === "stored" && st.id === 9, "scanning reads a build piece or a stored piece");
  ok(parseScan("https://example.test/elsewhere") === null && parseScan(42) === null && parseScan("") === null, "anything else isn't a piece label");
  ok(checkLines([" Guard  in place ", "", "Guard in place", "Blade sharp"]).join("|") === "Guard in place|Blade sharp" && checkLines("Guard\nBlade").length === 2 && checkLines(Array(20).fill(0).map((_, i) => `Line ${i}`)).length === 12, "check lines tidied, no repeats, at most 12");
  const now = new Date("2026-12-09T15:00:00Z");
  ok(preUseState(null, null, now) === "none" && preUseState("day", null, now) === "due" && preUseState("day", { passed: true, createdAt: new Date("2026-12-09T07:00:00Z") }, now) === "ok" && preUseState("day", { passed: true, createdAt: new Date("2026-12-08T16:00:00Z") }, now) === "due", "a daily check: due until done today");
  ok(preUseState("week", { passed: true, createdAt: new Date("2026-12-04T09:00:00Z") }, now) === "ok" && preUseState("week", { passed: true, createdAt: new Date("2026-12-01T09:00:00Z") }, now) === "due" && preUseState("week", { passed: false, createdAt: now }, now) === "failed", "a weekly check: good for 7 days; a fail stays failed");
  ok(fromFailedCheck(failedNote(["Guard"], "Fay")) && !fromFailedCheck("Broken blade") && !fromFailedCheck(null), "a pass only clears an out-of-use left by a failed check");

  const tag = crypto.randomBytes(4).toString("hex");
  const emails = ["wes", "fay"].map(x => `app-tws-${x}-${tag}@example.test`);
  const made = { users: [], entities: [] };
  try {
    const ws = await db.entity.create({ data: { name: `ZZ TWS ${tag}`, shortName: "ZZTWS", slug: `zz-tws-${tag}`, hasSpace: true, spaceKind: "workshop" } });
    const other = await db.entity.create({ data: { name: `ZZ Other ${tag}`, slug: `zz-oth-${tag}`, hasSpace: true, spaceKind: "workshop" } });
    made.entities.push(ws.id, other.id);
    const wes = await db.user.create({ data: { email: emails[0], name: `ZZ Wes ${tag}`, role: "member", passwordHash: "x", homeEntityId: ws.id, permissions: JSON.stringify({ modules: ["productions"], allProductions: false }) } });
    const fay = await db.user.create({ data: { email: emails[1], name: `ZZ Fay ${tag}`, role: "freelancer", passwordHash: "x", homeEntityId: ws.id } });
    made.users.push(wes.id, fay.id);
    const fayP = await db.staffProfile.create({ data: { entityId: ws.id, name: fay.name, email: emails[1] } });
    const gus = await db.staffProfile.create({ data: { entityId: ws.id, name: `ZZ Gus ${tag}` } });
    const hal = await db.staffProfile.create({ data: { entityId: ws.id, name: `ZZ Hal ${tag}` } });
    const job = await db.job.create({ data: { number: `ZZ-${tag}-1`, title: `ZZ Palace set ${tag}`, entityId: ws.id, jobType: "workshop", stage: "build", status: "active" } });
    const job2 = await db.job.create({ data: { number: `ZZ-${tag}-2`, title: `ZZ Panto set ${tag}`, entityId: ws.id, jobType: "workshop", stage: "technical_design", status: "active" } });
    const far = await db.job.create({ data: { number: `ZZ-${tag}-3`, title: `ZZ Elsewhere ${tag}`, entityId: other.id, jobType: "workshop", stage: "build", status: "active" } });
    const part = await db.buildPart.create({ data: { jobId: job.id, label: `ZZ Flat A ${tag}`, userId: fay.id, startDate: new Date(), days: 2 } });
    const farPart = await db.buildPart.create({ data: { jobId: far.id, label: `ZZ Far flat ${tag}` } });
    const mon = new Date(); mon.setUTCHours(0, 0, 0, 0); mon.setUTCDate(mon.getUTCDate() - ((mon.getUTCDay() + 6) % 7) - 7);
    const monday = mon.toISOString().slice(0, 10);
    const book = (profileId, department, head) => db.buildStaff.create({ data: { jobId: job.id, profileId, department, head, status: "booked", startDate: mon, endDate: new Date(mon.getTime() + 4 * 86_400_000), weeks: { create: [{ monday: mon, days: 5, status: "accepted" }] } } });
    const fayB = await book(fayP.id, "carpentry", true);
    const gusB = await book(gus.id, "carpentry", false);
    const halB = await book(hal.id, "scenic", false);

    // Its own made-up address for the sign-in limit (30 per 15 minutes per address): the whole suite runs from one
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // in CI, and app-api alone uses half
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "tws", deviceName: "Test phone", platform: "android" }) }));
      return { token: v.token, go: (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }) };
    };
    const W = await phone(emails[0], "468031"), F = await phone(emails[1], "468032");
    ok(!!W.token && !!F.token, "workshop staff and a workshop freelancer both sign in to TWS Hub");
    const w = W.go, f = F.go;

    // ── Clocking ──────────────────────────────────────────────────────────
    const fc = await json(await f("/api/staff-app/tws/clock"));
    ok(fc.space?.slug === ws.slug && fc.jobs?.map(j => j.id).join() === String(job.id) && fc.on === null, "a freelancer can clock in on the build they're on, and only that one");
    ok((await f("/api/staff-app/tws/clock", { action: "on", jobId: job2.id })).status === 400, "not on a build they aren't on");
    const on = await json(await f("/api/staff-app/tws/clock", { action: "on", jobId: job.id }));
    ok(on.on?.jobId === job.id && on.whosIn?.some(x => x.name === fay.name && x.freelancer), "clocked in, and in Who's in as a freelancer");
    const wc = await json(await w("/api/staff-app/tws/clock"));
    ok(wc.jobs?.length === 2 && wc.whosIn?.some(x => x.name === fay.name && x.build === job.title), "staff can pick any live build, and see who's in");
    await f("/api/staff-app/tws/clock", { action: "off" });
    ok((await db.clockEntry.count({ where: { userId: fay.id } })) === 0, "clocking out within 15 minutes is taken as a mistake");
    await f("/api/staff-app/tws/clock", { action: "on", jobId: job.id });
    await db.clockEntry.updateMany({ where: { userId: fay.id, endAt: null }, data: { startAt: new Date(Date.now() - 3 * 3600e3) } });
    const fOff = await f("/api/staff-app/tws/clock", { action: "off" });
    const fe = await db.clockEntry.findFirst({ where: { userId: fay.id } });
    ok(fOff.status === 200 && fe?.endAt && fe.timeEntryId === null && (await db.timeEntry.count({ where: { userId: fay.id } })) === 0, "a freelancer's clocked time is kept, but not costed again (their pay is confirmed days)");
    await w("/api/staff-app/tws/clock", { action: "on", jobId: job.id });
    await db.clockEntry.updateMany({ where: { userId: wes.id, endAt: null }, data: { startAt: new Date(Date.now() - 2 * 3600e3) } });
    await w("/api/staff-app/tws/clock", { action: "on", jobId: job2.id });
    const te = await db.timeEntry.findFirst({ where: { userId: wes.id } });
    const wNow = await json(await w("/api/staff-app/tws/clock"));
    ok(te?.jobId === job.id && te.days === 0.5 && wNow.on?.jobId === job2.id, "staff switching builds logs the last one's time as half a day, like the tablet");
    ok((await f("/api/staff-app/tws/clock", { action: "off" })).status === 400, "can't clock out when not in");

    // ── Scanning ──────────────────────────────────────────────────────────
    await db.piecePackage.create({ data: { partId: part.id, itemNumber: 7, weightKg: 42.5, trailer: "1", loadingPosition: "Front left", completedAt: new Date() } });
    const code = partLabelUrl("https://hub.example.test", ws.slug, job.id, part.id);
    const sc = await json(await f("/api/staff-app/tws/scan", { code }));
    ok(sc.kind === "part" && sc.piece === part.label && sc.weightKg === 42.5 && sc.loadingPosition === "Front left" && sc.itemNumber === 7 && sc.state === "packaged", "scanning the label shows the piece, weight, loading position and item");
    const ld = await f(`/api/piece-packages/${part.id}`, { action: "loaded" });
    ok(ld.status === 200 && (await json(await f("/api/staff-app/tws/scan", { code }))).state === "loaded", "the freelancer marks it loaded (the Hub's own route)");
    ok((await f("/api/staff-app/tws/scan", { code: partLabelUrl("https://x", other.slug, far.id, farPart.id) })).status === 404, "another workshop's label isn't shown");
    ok((await f("/api/staff-app/tws/scan", { code: "hello" })).status === 400, "something that isn't a label");

    // ── Pre-use checks ────────────────────────────────────────────────────
    const saw = await db.machine.create({ data: { entityId: ws.id, name: `ZZ Panel saw ${tag}`, useCheckEvery: "day", useChecks: JSON.stringify(["Guard in place", "Blade sharp"]) } });
    let sf = await json(await f("/api/staff-app/tws/safety"));
    const row = () => sf.checks?.find(c => c.id === saw.id);
    ok(row()?.check.state === "due" && row().canCheck === false && sf.inductions?.find(c => c.id === saw.id)?.induction === "none", "the saw's daily check is due; Fay isn't inducted, so can't do it");
    ok((await f(`/api/staff-app/tws/machines/${saw.id}`, { passed: true })).status === 403, "not inducted: can't record a check");
    await db.machineInduction.create({ data: { machineId: saw.id, userId: fay.id, personName: fay.name, trainerName: "ZZ Trainer", inductedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 300 * 86_400_000), traineeSignature: "x", trainerSignature: "x" } });
    const fail = await json(await f(`/api/staff-app/tws/machines/${saw.id}`, { passed: false, failed: ["Guard in place", "Not a line"], notes: "Guard cracked" }));
    let m = await db.machine.findUnique({ where: { id: saw.id } });
    const last = await db.machineUseCheck.findFirst({ where: { machineId: saw.id }, orderBy: { id: "desc" } });
    ok(fail.outOfUse === true && m.outOfUseAt && fromFailedCheck(m.outOfUseNote) && JSON.parse(last.failed).join() === "Guard in place", "a fail takes it out of use, keeping only real check lines");
    ok((await db.notification.count({ where: { userId: wes.id, kind: "equipment_failed" } })) === 1, "workshop staff are told");
    sf = await json(await f("/api/staff-app/tws/safety"));
    ok(row()?.check.state === "failed" && !!row().outOfUse, "it shows as failed and out of use");
    const pass = await json(await f(`/api/staff-app/tws/machines/${saw.id}`, { passed: true }));
    m = await db.machine.findUnique({ where: { id: saw.id } });
    ok(pass.outOfUse === false && m.outOfUseAt === null, "a pass puts it back in use");
    await db.machine.update({ where: { id: saw.id }, data: { outOfUseAt: new Date(), outOfUseNote: "Broken blade" } });
    const pass2 = await json(await f(`/api/staff-app/tws/machines/${saw.id}`, { passed: true }));
    m = await db.machine.findUnique({ where: { id: saw.id } });
    ok(pass2.outOfUse === true && m.outOfUseNote === "Broken blade", "but not one taken out of use by hand");
    ok((await f(`/api/staff-app/tws/machines/${saw.id}`, { space: ws.slug, every: "week", lines: ["X"] }, "PUT")).status === 403, "freelancers can't set up checks");
    const put = await w(`/api/staff-app/tws/machines/${saw.id}`, { space: ws.slug, every: "week", lines: ["Guard in place", "Dust extraction on"] }, "PUT");
    m = await db.machine.findUnique({ where: { id: saw.id } });
    ok(put.status === 200 && m.useCheckEvery === "week" && JSON.parse(m.useChecks).length === 2, "workshop staff set the check up");
    ok((await w(`/api/staff-app/tws/machines/${saw.id}`, { space: ws.slug, every: "day", lines: [] }, "PUT")).status === 400, "a check needs at least one line");

    // ── Builds ────────────────────────────────────────────────────────────
    const fb = await json(await f("/api/staff-app/tws/builds"));
    const wb = await json(await w(`/api/staff-app/tws/builds?space=${ws.slug}`));
    ok(fb.live?.map(b => b.id).join() === String(job.id) && wb.live?.length + wb.quotes?.length + wb.delivered?.length === 2, "a freelancer sees the build they're on; staff see the workshop's builds");
    const bv = await json(await f(`/api/staff-app/tws/builds/${job.id}`));
    ok(bv.stages?.length === 11 && bv.staffing?.some(s => s.name === fay.name && s.head) && bv.stageLabel, "a build's 11 stages and who's on it");
    ok((await f(`/api/staff-app/tws/builds/${job2.id}`)).status === 404 && !JSON.stringify(bv).includes("Rate"), "not a build they aren't on; no money");

    // (Scenery labels draw the same partLabelUrl as a QR code: the page needs a website sign-in, so it isn't
    // fetched here.)

    // ── Confirming days ───────────────────────────────────────────────────
    const fl = await json(await f("/api/staff-app/tws/confirm"));
    const names = (fl.weeks ?? []).map(x => x.name);
    ok(fl.me?.lead && names.includes(gus.name) && !names.includes(hal.name), "Fay, carpentry lead, sees her department's weeks, not scenic's");
    const cf = await f("/api/staff-app/tws/confirm", { bookingId: gusB.id, monday, days: 4.5 }, "PUT");
    ok(cf.status === 200 && (await db.buildStaffWeek.findFirst({ where: { bookingId: gusB.id } }))?.workedDays === 4.5, "a freelancer lead confirms a carpenter's days");
    ok((await f("/api/staff-app/tws/confirm", { bookingId: halB.id, monday, days: 5 }, "PUT")).status === 403, "but not another department's");
    ok(!names.includes(fay.name) && (await f("/api/staff-app/tws/confirm", { bookingId: fayB.id, monday, days: 5 }, "PUT")).status === 403, "nor her own: a manager confirms a lead's days");
    ok((await f("/api/staff-app/tws/confirm", { bookingId: gusB.id, monday, days: 9 }, "PUT")).status === 400, "0 to 7 days only");
    const wl = await json(await w("/api/staff-app/tws/confirm"));
    ok(wl.me?.lead === false && wl.me.manager === false && wl.weeks.length === 0, "staff who aren't a lead or manager have nothing to confirm");
    await db.user.update({ where: { id: wes.id }, data: { workshopManager: true } });
    const wm = await json(await w("/api/staff-app/tws/confirm"));
    ok(wm.me?.manager && wm.weeks.some(x => x.name === hal.name) && wm.weeks.find(x => x.name === gus.name)?.confirmedBy === fay.name, "a workshop manager sees everyone's, and who confirmed");

  } finally {
    await db.job.deleteMany({ where: { entityId: { in: made.entities } } }).catch(() => {});
    await db.machine.deleteMany({ where: { entityId: { in: made.entities } } }).catch(() => {});
    await db.staffProfile.deleteMany({ where: { entityId: { in: made.entities } } }).catch(() => {});
    await db.entity.deleteMany({ where: { id: { in: made.entities } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
