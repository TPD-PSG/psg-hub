import { run, BASE } from "./lib.mjs";
import { completeBlock, submitBlock, workStageBlock, statusAfterProgress, DEFAULT_CHECKS } from "../lib/pieceWork.ts";

// TWS stage rework step 4: the Build and Scenic stages, piece by piece. Build work per department
// with a checklist, drawings and references, problems and questions to the head or the PM, and a
// test-assembly photo on completion. Scenic: progress notes, submit for internal checks (a photo
// and a to-do for the PM), and only the PM marks it complete. Staff logins work from My work.
export default () => run("piece-work", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json();
  const made = { entity: null, freeHome: undefined };
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    ok(DEFAULT_CHECKS.carpentry.includes("Trial fit done") && DEFAULT_CHECKS.fabrication.length === 5, "each department's work starts with a standard checklist");
    ok(/2 checklist items/.test(completeBlock({ department: "carpentry", status: "on" }, [{ done: true }, { done: false }, { done: false }], 0, false)), "build work waits for its checklist");
    ok(/still open/.test(completeBlock({ department: "carpentry", status: "on" }, [{ done: true }], 1, true)), "…and for open problems or questions");
    ok(/internal checks/.test(completeBlock({ department: "scenic", status: "on" }, [], 0, true)) && /project manager/.test(completeBlock({ department: "scenic", status: "checks" }, [], 0, false)) && completeBlock({ department: "scenic", status: "checks" }, [], 0, true) === null, "scenic: submitted for checks first, then only the PM signs it off");
    ok(submitBlock({ department: "scenic", status: "on" }, 0) === null && submitBlock({ department: "scenic", status: "checks" }, 0) && submitBlock({ department: "carpentry", status: "on" }, 0), "only scenic work is submitted for checks, once");
    ok(statusAfterProgress("todo", true) === "on" && statusAfterProgress("checks", true) === "checks", "work is under way once anything's done");
    ok(/1 piece's work/.test(workStageBlock("build", [{ department: "carpentry", status: "done" }, { department: "fabrication", status: "on" }, { department: "scenic", status: "todo" }])) && workStageBlock("scenic", [{ department: "scenic", status: "done" }]) === null, "a stage completes once every piece's work is complete");

    // ── A build ──────────────────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "Piece work test workshop", slug: "piece-work-test", hasSpace: true } });
    const [carp, fab, scen] = await Promise.all(["Carpentry", "Fabrication", "Scenic"].map(name => db.workshopDiscipline.create({ data: { entityId: made.entity.id, name } })));
    const job = await db.job.create({ data: { number: "J-2099-881", title: "Piece work test palace", jobType: "workshop", entityId: made.entity.id, stage: "build", pmUserId: admin.id } });
    const arch = await db.buildPart.create({ data: { jobId: job.id, label: "Arch", stages: { create: [{ disciplineId: carp.id, hours: 16 }, { disciplineId: scen.id, hours: 8 }] } } });
    const door = await db.buildPart.create({ data: { jobId: job.id, label: "Door", stages: { create: [{ disciplineId: fab.id, hours: 8 }] } } });
    const other = await db.job.create({ data: { number: "J-2099-882", title: "Piece work other job", jobType: "workshop", entityId: made.entity.id, stage: "build" } });
    // A staff login on the build: booked in its Staffing
    made.freeHome = (await db.user.findUnique({ where: { id: free.id }, select: { homeEntityId: true } })).homeEntityId;
    await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.entity.id } });
    const prof = await db.staffProfile.create({ data: { entityId: made.entity.id, name: "Free Lance", email: free.email.toLowerCase() } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: prof.id, department: "carpentry", status: "booked" } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const form = (who, url, fields) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v); return fetch(BASE + url, { method: "POST", body: fd, headers: { cookie: who.cookie } }); };
    const png = () => new Blob([PNG], { type: "image/png" });
    const B = `/api/build-pieces/${job.id}?stage=build`, S = `/api/build-pieces/${job.id}?stage=scenic`;

    let d = await json(await m(B));
    const archP = () => d.pieces.find(p => p.id === arch.id), doorP = () => d.pieces.find(p => p.id === door.id);
    ok(archP().work.length === 1 && archP().work[0].department === "carpentry" && archP().work[0].checks.length === 5 && doorP().work[0].department === "fabrication", "each piece gets its build work from the quote's labour: Arch carpentry, Door fabrication");
    ok(d.pm === admin.email.split("@")[0] && d.me.staff && !d.me.pm, "the build's project manager shows; a member isn't the PM");
    const fs1 = (await f(B)).status, fs2 = (await f(`/api/build-pieces/${other.id}?stage=build`)).status;
    ok(fs1 === 200 && fs2 === 403, "a staff login works on builds they're on, not others");
    ok([401, 403].includes((await c(B)).status), "clients can't");

    // Checklist and notes (by the staff login)
    let work = archP().work[0];
    ok((await post(f, `/api/piece-work/${work.id}`, { action: "complete" }, "PATCH")).status === 409, "it can't be completed with the checklist unticked");
    for (const ch of work.checks) d = await json(await post(f, `/api/piece-checks/${ch.id}`, { done: true }, "PATCH"));
    work = archP().work[0];
    ok(work.checks.every(x => x.done) && work.status === "on", "a staff login ticks the checklist: it's under way");
    d = await json(await post(f, `/api/piece-work/${work.id}/checks`, { text: "Hinges greased" }));
    const extra = archP().work[0].checks.find(x => x.text === "Hinges greased");
    ok(extra && !extra.done, "a checklist item can be added");
    d = await json(await post(f, `/api/piece-checks/${extra.id}`, undefined, "DELETE"));
    ok(!archP().work[0].checks.some(x => x.text === "Hinges greased"), "…and removed");

    // Problems and questions
    d = await json(await post(f, `/api/parts/${arch.id}/issues`, { department: "carpentry", kind: "question", sendTo: "head", text: "Drawing says 2400, flat beside it is 2440?" }));
    const issue = archP().issues[0];
    ok(issue.status === "open" && issue.raisedBy === free.email.split("@")[0] && !issue.canAnswer, "a question is raised (a staff login can't answer it)");
    ok((await db.notification.count({ where: { userId: admin.id, title: { contains: "Question on Arch" } } })) === 1, "with no head of carpentry, it goes to the PM");
    ok(/still open/.test(archP().work[0].completeWhy ?? ""), "the work can't be completed while it's open");
    ok((await post(f, `/api/piece-issues/${issue.id}`, { answer: "2440" }, "PATCH")).status === 403, "only staff or the head answer");
    d = await json(await post(m, `/api/piece-issues/${issue.id}`, { answer: "2440, the drawing's being revised" }, "PATCH"));
    ok(archP().issues[0].status === "answered" && (await db.notification.count({ where: { userId: free.id, title: { contains: "Answered" } } })) === 1, "staff answer it, and whoever asked is told");

    // Drawings and references
    let r = await form(f, `/api/parts/${arch.id}/files`, { kind: "drawing", files: new Blob(["%PDF-1.4 test"], { type: "application/pdf" }), stage: "build" });
    d = await json(r);
    const file = archP().files[0];
    ok(r.status === 201 && file.kind === "drawing", "a technical drawing is added to the piece");
    ok((await f(file.url)).status === 200 && (await c(file.url)).status !== 200, "people on the build open it; others can't");
    ok((await form(f, `/api/parts/${arch.id}/files`, { kind: "drawing", files: new Blob(["x"], { type: "text/plain" }) })).status === 400, "drawings are PDFs or images");

    // Marking it complete, with a test-assembly photo
    work = archP().work[0];
    r = await form(f, `/api/piece-work/${work.id}/photo`, { kind: "test", photo: png() });
    ok(r.status === 201, "a test-assembly photo is added");
    r = await post(f, `/api/piece-work/${work.id}`, { action: "complete" }, "PATCH");
    d = await json(r);
    const doneW = archP().work[0];
    ok(r.status === 200 && doneW.status === "done" && doneW.completedBy === free.email.split("@")[0] && doneW.testPhotoUrl, "the Arch's carpentry is complete, with its test-assembly photo");
    ok((await db.spacePhoto.count({ where: { jobId: job.id, caption: { startsWith: "Test assembly (Carpentry): Arch" } } })) === 1, "the photo is with the build's photos");
    ok((await post(f, `/api/piece-checks/${doneW.checks[0].id}`, { done: false }, "PATCH")).status === 409, "a complete piece's checklist is locked");
    ok((await post(f, `/api/piece-work/${doneW.id}`, { action: "reopen" }, "PATCH")).status === 403, "staff logins can't reopen it");

    // Adding and removing a department's work
    ok((await post(f, `/api/build-pieces/${job.id}`, { partId: arch.id, department: "props" })).status === 403, "staff logins don't add work");
    d = await json(await post(m, `/api/build-pieces/${job.id}`, { partId: arch.id, department: "props" }));
    const props = archP().work.find(x => x.department === "props");
    ok(props && props.checks.length === DEFAULT_CHECKS.props.length, "PSG staff add prop making to the Arch");
    d = await json(await post(m, `/api/piece-work/${props.id}`, undefined, "DELETE"));
    ok(!archP().work.some(x => x.department === "props"), "…and remove it while it's not started");

    // The Build stage
    await db.jobStage.createMany({ data: [{ jobId: job.id, stage: "quote", status: "done" }, { jobId: job.id, stage: "confirmation", status: "done" }, { jobId: job.id, stage: "build", status: "open" }, { jobId: job.id, stage: "scenic", status: "open" }] });
    let stg = await json(await m(`/api/jobs/${job.id}/stages`));
    ok(/1 piece's work isn't complete/.test(stg.stages.find(s => s.stage === "build").completeWhy ?? ""), "the Build stage waits for the Door");
    const dw = doorP().work[0];
    for (const ch of dw.checks) await post(m, `/api/piece-checks/${ch.id}`, { done: true }, "PATCH");
    await post(m, `/api/piece-work/${dw.id}`, { action: "complete" }, "PATCH");
    ok((await post(m, `/api/jobs/${job.id}/stages`, { stage: "build", action: "complete" })).status === 200, "with every piece complete, Build can be marked complete");

    // ── Scenic ───────────────────────────────────────────────────────────────
    const img = await db.buildSample.create({ data: { jobId: job.id, partId: arch.id, name: "Aged stone", status: "approved", images: { create: { round: 1, mime: "image/png", data: Buffer.from(PNG).toString("base64") } } }, include: { images: true } });
    await db.buildSample.update({ where: { id: img.id }, data: { approvedImageId: img.images[0].id } });
    d = await json(await f(S));
    const sw = archP().work[0];
    ok(sw.department === "scenic" && archP().approvedSamples[0]?.name === "Aged stone" && !doorP().work.length, "Scenic lists the Arch's scenic work with its approved sample");
    ok((await f(archP().approvedSamples[0].url)).status === 200, "…which the staff login can see");
    ok((await post(a, `/api/piece-work/${sw.id}`, { action: "complete" }, "PATCH")).status === 409, "the scenic finish can't be completed before internal checks");
    d = await json(await post(f, `/api/piece-work/${sw.id}`, { notes: "Base coat done, glazing tomorrow" }, "PATCH"));
    ok(archP().work[0].notes === "Base coat done, glazing tomorrow" && archP().work[0].status === "on", "a staff login keeps progress notes");
    ok((await form(f, `/api/piece-work/${sw.id}/photo`, { kind: "check" })).status === 400, "submitting for checks needs a photo");
    r = await form(f, `/api/piece-work/${sw.id}/photo`, { kind: "check", photo: png(), note: "Look at the top left corner" });
    d = await json(r);
    const task = await db.task.findFirst({ where: { title: "Check Arch scenic finish", assigneeUserId: admin.id } });
    ok(r.status === 201 && archP().work[0].status === "checks" && archP().work[0].submittedPhotoUrl, "submitted for internal checks with a photo");
    ok(task?.status === "todo" && /Piece work test palace/.test(task.description ?? ""), "“Check Arch scenic finish” is on the PM's to-do list");
    ok((await form(f, `/api/piece-work/${sw.id}/photo`, { kind: "check", photo: png() })).status === 409, "it can't be submitted twice");
    ok((await post(f, `/api/piece-work/${sw.id}`, { action: "complete" }, "PATCH")).status === 409 && (await post(m, `/api/piece-work/${sw.id}`, { action: "complete" }, "PATCH")).status === 409, "only the PM can mark it complete");
    r = await post(a, `/api/piece-work/${sw.id}`, { action: "complete" }, "PATCH");
    ok(r.status === 200 && (await db.task.findUnique({ where: { id: task.id } })).status === "done", "the PM marks it complete, which ticks off their to-do");
    await post(a, `/api/piece-work/${sw.id}`, { action: "reopen" }, "PATCH");
    ok((await db.task.findUnique({ where: { id: task.id } })).status === "todo", "reopening it puts the PM's check back on their to-do list (audit 1 Dec)");
    await post(a, `/api/piece-work/${sw.id}`, { action: "complete" }, "PATCH");
    ok((await post(m, `/api/jobs/${job.id}/stages`, { stage: "scenic", action: "complete" })).status === 200, "Scenic can be marked complete");

    // The project manager
    ok((await post(m, `/api/jobs/${job.id}/build`, { pmUserId: free.id }, "PATCH")).status === 400, "the PM is one of PSG's staff");
    r = await post(m, `/api/jobs/${job.id}/build`, { pmUserId: member.id }, "PATCH");
    ok(r.status === 200 && (await json(await m(B))).me.pm, "the PM can be changed; the new PM can sign things off");

    // Pages
    const mw = (await (await f(`/spaces/${made.entity.slug}/my-work`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(mw.includes("Pieces on your builds") && mw.includes("Piece work test palace"), "a staff login sees their builds' pieces in My work");
    const bp = await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/build`, { headers: { accept: "text/html" } })).text();
    ok(bp.includes('aria-label="Pieces: build"') && bp.includes("Project manager"), "the Build stage page has the pieces panel and the PM");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.freeHome !== undefined) await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.freeHome } }).catch(() => {});
    if (made.entity) { await db.job.deleteMany({ where: { entityId: made.entity.id } }); await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {}); }
    await db.task.deleteMany({ where: { title: "Check Arch scenic finish" } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { contains: "on Arch" } }, { title: "Check Arch scenic finish" }] } }).catch(() => {});
  }
});

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
