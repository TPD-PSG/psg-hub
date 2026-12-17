import { run } from "./lib.mjs";
import { pieceMissing, finishedBlock, crewFields, trailerFields, deliveryEvents, nextTrailerMove, countdownText, monthWeeks } from "../lib/delivery.ts";

// TWS stage rework step 6: Finished (every piece green when it's complete at every stage, then
// "Mark build as finished") and the Delivery dashboard (to-be-loaded list, loading crew and call
// times, trailers with haulier and driver, calendar events and a countdown).
export default () => run("finished-delivery", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member] = users;
  const json = r => r.json();
  const made = { entity: null, freeHome: undefined };
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const done = { work: [{ department: "carpentry", status: "done" }, { department: "scenic", status: "done" }], approval: "approved", packaged: true, samples: ["approved"] };
    ok(pieceMissing(done).length === 0, "a piece complete at every stage is green");
    ok(pieceMissing({ ...done, work: [{ department: "carpentry", status: "on" }], approval: "attention", packaged: false, samples: ["with_designer"] }).join() === "Samples,Build,Final approval,Packaged", "a red piece lists what's left");
    ok(/Arch isn't complete yet \(Packaged\)/.test(finishedBlock([{ label: "Arch", missing: ["Packaged"] }, { label: "Door", missing: [] }])) && finishedBlock([{ label: "Door", missing: [] }]) === null && finishedBlock([]), "the build can be marked finished once every piece is green");
    ok("error" in crewFields({}, true) && "error" in crewFields({ name: "Sam", email: "nope" }, true) && crewFields({ name: " Sam ", callAt: "2026-12-14T07:00:00Z" }, true).data.name === "Sam", "loading crew need a name; email and call time are checked");
    ok("error" in trailerFields({ trailer: "1", arriveAt: "2026-12-14T09:00:00Z", departAt: "2026-12-14T08:00:00Z" }, true) && trailerFields({ trailer: "1", vehicleReg: "ab12 cde" }, true).data.vehicleReg === "AB12 CDE", "a trailer can't leave before it arrives; regs are capitals");
    ok("error" in trailerFields({ departAt: "2026-12-14T06:00:00Z" }, false, { arriveAt: new Date("2026-12-14T07:00:00Z"), departAt: null }), "…also when only the leaving time changes");
    const ev = deliveryEvents({
      trailers: [{ trailer: "1", arriveAt: "2026-12-14T07:00:00Z", departAt: "2026-12-14T12:00:00Z", deliverAt: "2026-12-15T09:00:00Z" }],
      crew: [{ name: "Sam", callAt: "2026-12-14T06:30:00Z" }, { name: "Jo", callAt: "2026-12-14T06:30:00Z" }],
      loads: [{ piece: "Arch", loadingAt: "2026-12-14T08:00:00Z" }], dueOut: "2026-12-14T00:00:00Z",
    });
    ok(ev.map(e => e.kind).join() === "due,call,arrive,loading,depart,deliver" && ev[1].label === "Crew call: Sam, Jo", "the calendar: everything with a time, in order; one crew call for the same time");
    ok(nextTrailerMove(ev, new Date("2026-12-14T08:00:00Z"))?.label === "Trailer 1 leaves" && nextTrailerMove(ev, new Date("2026-12-14T13:00:00Z")) === null, "the countdown counts to the next trailer arriving or leaving");
    ok(countdownText(2 * 86400000 + 4 * 3600000) === "2 days 4 hrs" && countdownText(3 * 3600000 + 12 * 60000) === "3 hrs 12 min" && countdownText(65000) === "1 min 5 sec", "countdown wording");
    const dec = monthWeeks(2026, 11);
    ok(dec[0][1] === "2026-12-01" && dec[0][0] === null && dec.flat().filter(Boolean).length === 31, "the calendar month starts on a Monday (1 Dec 2026 is a Tuesday)");

    // ── A build ──────────────────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "Delivery test workshop", slug: "delivery-test", hasSpace: true } });
    const job = await db.job.create({ data: { number: "J-2099-901", title: "Delivery test palace", jobType: "workshop", entityId: made.entity.id, stage: "packaged", endDate: new Date("2027-01-10"), deliveryMethod: "delivery" } });
    const arch = await db.buildPart.create({ data: { jobId: job.id, label: "Arch" } });
    const door = await db.buildPart.create({ data: { jobId: job.id, label: "Door" } });
    await db.pieceWork.createMany({ data: [{ partId: arch.id, department: "carpentry", status: "done" }, { partId: arch.id, department: "scenic", status: "done" }, { partId: door.id, department: "fabrication", status: "done" }] });
    await db.pieceApproval.createMany({ data: [{ partId: arch.id, status: "approved" }, { partId: door.id, status: "approved" }] });
    const bay = await db.storageLocation.create({ data: { entityId: made.entity.id, name: "Bay 1" } });
    await db.piecePackage.create({ data: { partId: arch.id, itemNumber: 1, lines: { create: { material: "crate", quantity: 1, unit: "each" } }, locationId: bay.id, weightKg: 500, trailer: "1", loadingAt: new Date("2027-01-09T08:00:00Z"), completedAt: new Date(), labelPrintedAt: new Date(), photoId: null } });
    await db.piecePackage.create({ data: { partId: door.id, itemNumber: 2, lines: { create: { material: "pallet", quantity: 1, unit: "each" } }, locationId: bay.id, weightKg: 120, trailer: "1" } });
    await db.jobStage.createMany({ data: ["quote", "confirmation", "technical_design", "staffing", "sampling", "build", "scenic", "final_approval"].map(stage => ({ jobId: job.id, stage, status: "done" })).concat([{ jobId: job.id, stage: "packaged", status: "open" }]) });
    made.freeHome = (await db.user.findUnique({ where: { id: free.id }, select: { homeEntityId: true } })).homeEntityId;
    await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.entity.id } });
    const prof = await db.staffProfile.create({ data: { entityId: made.entity.id, name: "Free Lance", email: free.email.toLowerCase(), phone: "07700 900123" } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: prof.id, department: "crew", status: "booked" } });
    await db.jobContact.create({ data: { jobId: job.id, role: "haulier", name: "Hal Haulier", company: "Stagetruck Ltd", phone: "01234 567890" } });
    const m = await login(member.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

    // ── Finished ─────────────────────────────────────────────────────────────
    const F = `/api/build-finished/${job.id}`;
    let d = await json(await f(F));
    const doorF = () => d.pieces.find(p => p.id === door.id);
    ok(d.pieces.find(p => p.id === arch.id).missing.length === 0 && doorF().missing.join() === "Packaged" && /Door isn't complete yet/.test(d.block), "Finished: the Arch is green, the Door red (not packaged)");
    ok([401, 403].includes((await c(F)).status), "clients can't see it");
    await db.piecePackage.update({ where: { partId: door.id }, data: { completedAt: new Date() } });
    await post(m, `/api/jobs/${job.id}/stages`, { stage: "packaged", action: "complete" });
    d = await json(await f(F));
    ok(!d.block && !d.finished, "once the Door's packaged, everything's green");
    let r = await post(m, `/api/jobs/${job.id}/stages`, { stage: "finished", action: "start" });
    ok(r.status === 200, "Finished starts once stages 3 to 9 are complete");
    await db.pieceApproval.update({ where: { partId: door.id }, data: { status: "attention" } });
    const s1 = await json(await m(`/api/jobs/${job.id}/stages`));
    ok(/Door isn't complete yet \(Final approval\)/.test(s1.stages.find(x => x.stage === "finished").completeWhy ?? ""), "the build can't be marked finished with a red piece");
    await db.pieceApproval.update({ where: { partId: door.id }, data: { status: "approved" } });
    r = await post(m, `/api/jobs/${job.id}/stages`, { stage: "finished", action: "complete" });
    d = await json(await f(F));
    ok(r.status === 200 && d.finished, "the build is marked finished");
    const s2 = await json(await m(`/api/jobs/${job.id}/stages`));
    ok(s2.stages.find(x => x.stage === "delivery").status === "open" && s2.headline === "delivery", "…which starts Delivery");

    // ── Delivery ─────────────────────────────────────────────────────────────
    const D = `/api/build-delivery/${job.id}`;
    d = await json(await f(D));
    ok(d.toLoad.length === 2 && d.toLoad[0].piece === "Arch" && d.totalKg === 620 && d.hauliers[0].company === "Stagetruck Ltd" && d.staff.length === 0, "a staff login sees the dashboard: the load list, 620 kg, the haulier (not the staff list)");
    ok((await post(f, D, { kind: "crew", name: "Sam" })).status === 403, "staff logins don't change the crew");
    r = await post(m, D, { kind: "crew", profileId: prof.id, role: "Forklift", callAt: "2027-01-09T06:30:00.000Z" });
    d = await json(r);
    ok(r.status === 201 && d.crew[0].name === "Free Lance" && d.crew[0].phone === "07700 900123" && d.crew[0].role === "Forklift", "PSG staff add loading crew from the staff list, with their phone");
    d = await json(await post(m, D, { kind: "crew", name: "Jo Agency", phone: "07700 900456", callAt: "2027-01-09T06:30:00.000Z" }));
    ok(d.crew.length === 2 && d.events.filter(e => e.kind === "call").length === 1, "…or someone else; same call time, one call on the calendar");
    ok((await post(m, D, { kind: "trailer", trailer: "1", arriveAt: "2027-01-09T09:00:00.000Z", departAt: "2027-01-09T08:00:00.000Z" })).status === 400, "a trailer can't leave before it arrives");
    r = await post(m, D, { kind: "trailer", trailer: "1", haulier: "Stagetruck Ltd", driverName: "Dave", driverPhone: "07700 900789", vehicleReg: "ab12 cde", arriveAt: "2027-01-09T07:00:00.000Z", departAt: "2027-01-09T13:00:00.000Z", deliverAt: "2027-01-10T09:00:00.000Z" });
    d = await json(r);
    const t = d.trailers[0];
    ok(r.status === 201 && t.vehicleReg === "AB12 CDE" && t.driverName === "Dave", "a trailer with its haulier, driver and reg");
    ok(d.next?.label === "Trailer 1 arrives" && d.events.some(e => e.kind === "loading") && d.events.some(e => e.kind === "due"), "the countdown is to the trailer arriving; loading and due-out are on the calendar");
    d = await json(await post(m, `/api/delivery-trailers/${t.id}`, { driverName: "Dee" }, "PATCH"));
    ok(d.trailers[0].driverName === "Dee", "the trailer's details can be changed");
    ok((await post(m, `/api/delivery-trailers/${t.id}`, { departAt: "2027-01-09T06:00:00.000Z" }, "PATCH")).status === 400, "…but not to leave before it arrives");
    ok((await post(f, `/api/delivery-trailers/${t.id}`, undefined, "DELETE")).status === 403, "staff logins can't remove it");
    await post(f, `/api/piece-packages/${arch.id}`, { action: "loaded" });
    d = await json(await f(D));
    ok(d.toLoad[0].loadedAt, "ticking a piece as loaded shows on the dashboard");
    d = await json(await post(m, `/api/delivery-crew/${d.crew.find(x => x.name === "Jo Agency").id}`, undefined, "DELETE"));
    ok(d.crew.length === 1, "a crew member can be removed");

    // ── Closing the job (17 Dec 2026, Rich) ─────────────────────────────────
    const B = `/api/jobs/${job.id}/build`;
    ok((await post(m, B, { complete: true }, "PATCH")).status === 400 && (await db.job.findUnique({ where: { id: job.id } })).status === "active", "the job can't be marked complete before Delivery is");
    await db.jobStage.upsert({ where: { jobId_stage: { jobId: job.id, stage: "delivery" } }, create: { jobId: job.id, stage: "delivery", status: "done" }, update: { status: "done" } });
    r = await post(m, B, { complete: true }, "PATCH");
    ok(r.status === 200 && (await db.job.findUnique({ where: { id: job.id } })).status === "complete", "once delivered, staff can mark the job complete");
    const sp = await json(await m(`/api/spaces/${made.entity.slug}`));
    ok(!sp.jobs.some(j => j.id === job.id), "…and it comes off the build board");
    await post(m, B, { complete: false }, "PATCH");
    ok((await db.job.findUnique({ where: { id: job.id } })).status === "active", "it can be reopened");
    ok((await post(c, B, { complete: true }, "PATCH")).status >= 400, "clients can't close a job");

    // Pages
    const fp = await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/finished`, { headers: { accept: "text/html" } })).text();
    const dp = await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/delivery`, { headers: { accept: "text/html" } })).text();
    ok(fp.includes('aria-label="Finished"') && dp.includes('aria-label="Delivery"'), "the stage pages have their panels");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.freeHome !== undefined) await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.freeHome } }).catch(() => {});
    if (made.entity) {
      await db.job.deleteMany({ where: { entityId: made.entity.id } });
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
  }
});
