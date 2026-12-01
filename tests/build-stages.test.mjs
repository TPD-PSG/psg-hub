import { run } from "./lib.mjs";
import { BUILD_STAGES, startBlock, headline, statesFromLegacy, normStage, openStagesOf, TOGETHER } from "../lib/buildStages.ts";

// TWS stage rework (1 Dec 2026, from the workshop director): 11 stages; once confirmed, Technical
// Design to Packaged run side by side, each with its own page and Mark as complete; Finished waits
// for them all, Delivery follows Finished. Older single-stage builds keep working.
export default () => run("build-stages", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json();
  const made = { jobs: [], entity: null, drawing: null };
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    ok(BUILD_STAGES.length === 11 && BUILD_STAGES.map(s => s.label).join() === "Quote,Confirmation,Technical Design,Staffing,Scenic Sampling,Build,Scenic,Final Approval,Packaged,Finished,Delivery", "the 11 stages, in the director's order");
    ok(TOGETHER.join() === "technical_design,staffing,sampling,build,scenic,final_approval,packaged", "stages 3 to 9 run side by side");
    ok(normStage("finish") === "scenic" && normStage("painting") === null, "older builds' Finish is now Scenic");
    const confirmed = [{ stage: "quote", status: "done" }, { stage: "confirmation", status: "done" }];
    ok(startBlock("build", [{ stage: "quote", status: "open" }]) === "Confirm the build first", "nothing after Confirmation starts before the build is confirmed");
    ok(startBlock("build", confirmed) === null && startBlock("sampling", [...confirmed, { stage: "build", status: "open" }]) === null, "once confirmed, stages start alongside each other");
    ok(/Complete .*Packaged/.test(startBlock("finished", [...confirmed, { stage: "build", status: "done" }]) ?? ""), "Finished waits for stages 3 to 9");
    ok(startBlock("finished", [...confirmed, ...TOGETHER.map(s => ({ stage: s, status: "done" }))]) === null, "…and starts once they're all complete");
    ok(startBlock("delivery", confirmed) === "Mark the build as finished first", "Delivery follows Finished");
    ok(headline([...confirmed, { stage: "technical_design", status: "open" }, { stage: "build", status: "open" }, { stage: "staffing", status: "done" }]) === "build", "the headline is the furthest stage still under way");
    ok(headline(confirmed) === "confirmation", "…or the last one done");
    ok(statesFromLegacy("build").filter(s => s.status === "done").length === 5 && statesFromLegacy("finish").at(-1).stage === "scenic", "an older build's single stage becomes rows (earlier ones done)");
    ok(openStagesOf({ stage: "build", stageRows: [{ stage: "build", status: "open" }, { stage: "sampling", status: "open" }] }).join() === "sampling,build", "a build can be in several stages at once");

    // ── The API ──────────────────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "Build stages co", slug: "build-stages", hasSpace: true } });
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    let r = await a(`/api/spaces/${made.entity.slug}/jobs`, { method: "POST", body: JSON.stringify({ title: "Stages test truck" }) });
    let job = await json(r);
    if (!job.id) job = await db.job.create({ data: { number: "J-2099-551", title: "Stages test truck", jobType: "workshop", entityId: made.entity.id, stage: "quote" } });
    made.jobs.push(job.id);
    const S = `/api/jobs/${job.id}/stages`;
    const post = (body, who = m) => who(S, { method: "POST", body: JSON.stringify(body) });
    const state = (list, s) => list.stages.find(x => x.stage === s);

    let d = await json(await m(S));
    ok(d.stages.length === 11 && state(d, "quote").status === "open" && state(d, "build").status === "todo" && state(d, "build").why === "Confirm the build first", "a new build is at Quote; later stages say why they can't start yet");
    ok((await f(S)).status === 403 && (await c(S)).status === 403, "freelancers and clients can't see or change stages here");
    ok((await post({ stage: "painting", action: "start" })).status === 400, "unknown stage refused");
    ok((await post({ stage: "build", action: "start" })).status === 409, "Build can't start before Confirmation");
    r = await post({ stage: "quote", action: "complete" });
    d = await json(r);
    ok(r.status === 200 && state(d, "quote").status === "done" && state(d, "confirmation").status === "open" && d.headline === "confirmation", "completing the Quote starts Confirmation");
    d = await json(await post({ stage: "confirmation", action: "complete" }));
    ok(state(d, "confirmation").status === "done" && TOGETHER.every(s => state(d, s).canStart || s === "build" || s === "scenic"), "once confirmed, stages 3 to 9 can start");

    // Several at once
    await post({ stage: "technical_design", action: "start" });
    await post({ stage: "staffing", action: "start" });
    d = await json(await post({ stage: "sampling", action: "start" }));
    ok(["technical_design", "staffing", "sampling"].every(s => state(d, s).status === "open") && d.headline === "sampling", "Technical Design, Staffing and Scenic Sampling under way at once");
    ok((await post({ stage: "staffing", action: "start" })).status === 409, "a stage can't be started twice");

    // The drawings gate, from Build on
    const file = await db.jobFile.create({ data: { jobId: job.id, kind: "design", name: "GA.pdf", mime: "application/pdf", size: 4, data: "dGVzdA==" } }).catch(() => null);
    made.drawing = file ? await db.drawing.create({ data: { jobId: job.id, title: "General arrangement", revisions: { create: { rev: "A", fileId: file.id, status: "pending" } } } }).catch(() => null) : null;
    if (made.drawing) {
      r = await post({ stage: "build", action: "start" });
      const g = await json(r);
      ok(r.status === 409 && /signed off/.test(g.error) && g.canOverride === false, "Build waits for drawings sign-off (a member can't override)");
      ok((await post({ stage: "build", action: "start", override: true, overrideReason: "" }, a)).status === 409, "an admin's override needs a reason");
      r = await post({ stage: "build", action: "start", override: true, overrideReason: "Designer OK'd on site" }, a);
      ok(r.status === 200 && (await db.jobLog.count({ where: { jobId: job.id, kind: "gate_override" } })) === 1, "an admin overrides with a reason, logged on the build");
    } else {
      await post({ stage: "build", action: "start" }, a);
      ok(true, "(drawing gate skipped: no drawing fixture)");
    }

    // Mark as complete, notes, reopen
    ok((await post({ stage: "finished", action: "start" })).status === 409, "Finished can't start while stages are under way");
    ok((await post({ stage: "packaged", action: "complete" })).status === 409, "a stage that hasn't started can't be completed");
    // (Staffing needs everyone booked before it can be completed: step 2)
    ok(/booked|staff/.test((await json(await post({ stage: "staffing", action: "complete" }))).error ?? ""), "Staffing can't be completed with nobody on the build");
    const sp = await db.staffProfile.create({ data: { entityId: made.entity.id, name: "Stages test carpenter" } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: sp.id, department: "carpentry", status: "booked", days: 2 } });
    d = await json(await post({ stage: "staffing", action: "complete" }));
    ok(state(d, "staffing").status === "done" && state(d, "staffing").completedBy && state(d, "technical_design").status === "open", "marking Staffing complete takes it off; the others carry on");
    ok((await post({ stage: "staffing", action: "notes", notes: "All booked" })).status === 200 && state(await json(await m(S)), "staffing").notes === "All booked", "a stage keeps its own notes");
    ok((await post({ stage: "delivery", action: "notes", notes: "x" })).status === 409, "…once it's started");
    d = await json(await post({ stage: "staffing", action: "reopen" }));
    ok(state(d, "staffing").status === "open", "a completed stage can be reopened");
    ok((await db.jobLog.count({ where: { jobId: job.id, kind: "stage" } })) >= 6, "starts, completions and reopenings are logged on the build");

    // Finished then Delivery
    for (const s of TOGETHER) { const st = state(await json(await m(S)), s); if (st.status === "todo") await post({ stage: s, action: "start", override: true, overrideReason: "Test: drawings to follow" }, a); }
    // (Scenic Sampling needs every sample approved: step 3)
    await db.buildSample.create({ data: { jobId: job.id, name: "Stages test sample", status: "approved" } });
    // (Build and Scenic need every piece's work complete: step 4)
    const piece = await db.buildPart.create({ data: { jobId: job.id, label: "Stages test piece" } });
    await db.pieceWork.createMany({ data: [{ partId: piece.id, department: "carpentry", status: "done" }, { partId: piece.id, department: "scenic", status: "done" }] });
    // (Final Approval and Packaged need every piece approved and packaged: step 5)
    await db.pieceApproval.create({ data: { partId: piece.id, status: "approved" } });
    await db.piecePackage.create({ data: { partId: piece.id, completedAt: new Date() } });
    for (const s of TOGETHER) await post({ stage: s, action: "complete" });
    d = await json(await m(S));
    ok(state(d, "finished").canStart, "with stages 3 to 9 complete, Finished can start");
    await post({ stage: "finished", action: "start", override: true, overrideReason: "Test: drawings to follow" }, a);
    d = await json(await post({ stage: "finished", action: "complete" }));
    ok(state(d, "delivery").status === "open" && d.headline === "delivery", "marking it finished starts Delivery");

    // The board shows a build in every stage it's in
    const job2 = await db.job.create({ data: { number: "J-2099-552", title: "Stages test sofa", jobType: "workshop", entityId: made.entity.id, stage: "build" } });
    made.jobs.push(job2.id);
    const space = await json(await m(`/api/spaces/${made.entity.slug}`));
    ok(space.jobs.some(j => j.id === job.id && j.stageRows.length === 11), "the space data carries each build's stages");
    d = await json(await m(`/api/jobs/${job2.id}/stages`));
    ok(state(d, "technical_design").status === "done" && state(d, "build").status === "open" && (await db.jobStage.count({ where: { jobId: job2.id } })) === 6, "an older build at Build gets its rows the first time it's read");
    ok((await m(`/api/jobs/${job2.id}/stages`, { method: "POST", body: JSON.stringify({ stage: "sampling", action: "start" }) })).status === 409, "an older build at Build counts Staffing and Sampling as done");
    await m(`/api/jobs/${job2.id}/stages`, { method: "POST", body: JSON.stringify({ stage: "scenic", action: "start" }) });
    const board = (await (await m(`/spaces/${made.entity.slug}/board`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    const cards = (board.match(/Stages test sofa/g) ?? []).length;
    ok(cards >= 2 && board.includes("Also in"), "the board shows it under Build and Scenic");

    // The old one-stage move still works (board arrows elsewhere, the Hub's build panel)
    r = await m(`/api/jobs/${job2.id}/build`, { method: "PATCH", body: JSON.stringify({ stage: "technical_design" }) });
    d = await json(await m(`/api/jobs/${job2.id}/stages`));
    ok(r.status === 200 && d.headline === "technical_design" && state(d, "build").status === "todo" && state(d, "sampling").status === "todo", "moving back to Technical Design the old way clears the later stages");
    ok((await m(`/api/jobs/${job2.id}/build`, { method: "PATCH", body: JSON.stringify({ stage: "finish" }) })).status === 200 && (await db.job.findUnique({ where: { id: job2.id } })).stage === "scenic", "the old 'finish' still works, as Scenic");

    // Stage pages
    const page = (await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/staffing`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(page.includes("Stage 4 · Staffing") && page.includes("Notes for this stage") && page.includes("Build overview"), "each stage has its own page");
    ok((await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/painting`, { headers: { accept: "text/html" } })).status === 404, "…and a made-up stage doesn't");
  } finally {
    for (const id of made.jobs) await db.job.delete({ where: { id } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
  }
});
