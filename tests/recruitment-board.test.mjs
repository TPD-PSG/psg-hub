import { run, BASE } from "./lib.mjs";

// Recruitment, stage 3 (10 Dec 2026): the applicants board. Stages switched off per job (never New or
// Hired, never one with someone in it), moving one or several, disqualifying with a reason and an email
// (none sent to .test addresses), bringing someone back, bulk email, adding by hand with a CV, every
// move logged, the list across jobs with filters, the export, and the email templates (admins only).
export default () => run("recruitment-board", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const made = { jobs: [], templates: [] };
  try {
    const core = await import("../lib/recruitmentCore.ts");
    ok(core.parseStagesOff('["culture_fit","new","hired","nonsense","culture_fit"]').join() === "culture_fit", "stages off: unknown, repeated, New and Hired dropped");
    ok(core.jobStages('["task"]').filter(s => s.on).length === 9 && core.jobStages(null)[0].key === "new" && core.jobStages(null)[9].key === "hired", "a job's stages keep Sage's order");
    ok(core.stagesOffError(["interview"], new Set(["interview"])).includes("has applicants") && core.stagesOffError(["hired"], new Set()).includes("can't") && core.stagesOffError(["task"], new Set(["new"])) === null, "a stage in use, or New/Hired, can't be switched off");
    ok(core.fillTemplate("Hi {first_name}, re {job_title} at {company} {other}", { name: "ZZ Sam Smith", jobTitle: "Carpenter", company: "TWS" }) === "Hi ZZ, re Carpenter at TWS {other}", "templates fill in the name, job and company");
    ok(core.textToHtml("a <b>\nc\n\nd") === "<p>a &lt;b&gt;<br>c</p><p>d</p>", "template text becomes safe email paragraphs");
    ok(core.csvCell("=HYPERLINK(1)") === "'=HYPERLINK(1)" && core.csvCell('a,"b"') === '"a,""b"""', "the export can't run spreadsheet formulas");
    const f = core.parseApplicantFilters(new URLSearchParams("job=4&stage=interview&source=indeed&status=nope&from=2026-12-01&to=bad"));
    ok(f.job === 4 && f.stage === "interview" && f.source === "indeed" && f.status === null && f.from && f.to === null, "list filters: odd values ignored");

    const m = await login(member.email), a = await login(admin.email), fl = await login(freelancer.email);
    const tws = await db.recCompany.findUnique({ where: { code: "TWS" } });
    let r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Board carpenter", advert: "ZZ", closingDate: new Date(Date.now() + 9 * 86400e3).toISOString().slice(0, 10) }) });
    const id = (await r.json()).id; made.jobs.push(id);
    const mk = (n, extra = {}) => db.recApplicant.create({ data: { jobId: id, name: `ZZ Person ${n}`, email: `zz-board-${n}@example.test`, source: "tws_site", ...extra, events: { create: { kind: "applied", toStage: "new", text: "Applied" } } } });
    const p1 = await mk(1), p2 = await mk(2), p3 = await mk(3, { consent: "any", source: "indeed" });
    const act = body => m(`/api/recruitment/jobs/${id}/applicants`, { method: "POST", body: JSON.stringify(body) });

    let b = await (await m(`/api/recruitment/jobs/${id}/board`)).json();
    ok(b.stages.length === 10 && b.applicants.length === 3 && b.templates.some(t => t.kind === "disqualify"), "the board: 10 stages, the applicants and the disqualify emails");
    ok((await fl(`/api/recruitment/jobs/${id}/board`)).status === 403, "freelancers can't see the board");

    r = await act({ action: "move", ids: [p1.id, p2.id], to: "cv_review" });
    ok(r.status === 200 && (await r.json()).moved === 2, "two moved together to CV review");
    r = await m(`/api/recruitment/jobs/${id}/board`, { method: "PUT", body: JSON.stringify({ stagesOff: ["cv_review"] }) });
    ok(r.status === 400 && (await r.json()).error.includes("has applicants"), "CV review can't be switched off with people in it");
    r = await m(`/api/recruitment/jobs/${id}/board`, { method: "PUT", body: JSON.stringify({ stagesOff: ["culture_fit", "task"] }) });
    b = await (await m(`/api/recruitment/jobs/${id}/board`)).json();
    ok(r.status === 200 && b.stages.filter(s => !s.on).map(s => s.key).join() === "task,culture_fit", "stages switched off for this job, order unchanged");
    ok((await db.recJobEvent.count({ where: { jobId: id, text: { contains: "Switched off" } } })) === 1, "switching stages off is logged on the job");
    r = await act({ action: "move", ids: [p1.id], to: "culture_fit" });
    ok(r.status === 400 && (await r.json()).error.includes("switched off"), "no moving to a switched-off stage");
    ok((await act({ action: "move", ids: [p1.id], to: "made_up" })).status === 400, "no moving to a stage that doesn't exist");

    r = await act({ action: "disqualify", ids: [p2.id], reason: "" , email: "none" });
    ok(r.status === 400, "disqualifying needs a reason");
    r = await act({ action: "disqualify", ids: [p2.id], reason: "Not enough experience", subject: "Your application: {job_title}", body: "Hello {first_name}" });
    const d = await r.json();
    ok(r.status === 200 && d.disqualified === 1 && d.sent === 0, "disqualified with a reason; no email goes to a .test address");
    const p2now = await db.recApplicant.findUnique({ where: { id: p2.id }, include: { events: { orderBy: { id: "desc" }, take: 1 } } });
    ok(p2now.status === "disqualified" && p2now.disqualifyReason === "Not enough experience" && p2now.events[0].text.includes("Disqualified at CV review: Not enough experience") && p2now.events[0].text.includes("Email not sent"), "the reason and the email are on their log");
    r = await act({ action: "move", ids: [p2.id], to: "phone_screen" });
    const p2back = await db.recApplicant.findUnique({ where: { id: p2.id } });
    ok(r.status === 200 && p2back.status === "active" && p2back.stage === "phone_screen" && !p2back.disqualifyReason, "dragging a disqualified person to a stage brings them back");

    r = await act({ action: "email", ids: [p1.id, p3.id], subject: "ZZ Next steps for {job_title}", body: "Hello {first_name}" });
    ok(r.status === 200 && (await r.json()).notSent === 2 && (await db.recApplicantEvent.count({ where: { applicantId: p3.id, kind: "emailed", text: { contains: "ZZ Next steps for ZZ Board carpenter" } } })) === 1, "bulk email: each person's log shows it (not sent to .test)");
    ok((await act({ action: "email", ids: [p1.id], subject: "", body: "x" })).status === 400, "an email needs a subject and message");

    // Someone on another job can't be moved from here
    const other = await db.recJob.create({ data: { companyId: tws.id, slug: `zz-board-other-${Date.now()}`, title: "ZZ Other" } }); made.jobs.push(other.id);
    const stranger = await db.recApplicant.create({ data: { jobId: other.id, name: "ZZ Stranger", email: "zz-stranger@example.test" } });
    r = await act({ action: "move", ids: [stranger.id], to: "interview" });
    ok(r.status === 400 && (await db.recApplicant.findUnique({ where: { id: stranger.id } })).stage === "new", "applicants on another job are left alone");

    // Added by hand, with a CV
    const fd = new FormData();
    fd.append("name", "ZZ Walk In"); fd.append("email", "ZZ-walkin@Example.test"); fd.append("source", "referral"); fd.append("consent", "any");
    fd.append("cv", new Blob(["%PDF-1.4 ZZ"], { type: "application/pdf" }), "zz-walkin.pdf");
    const upload = body => fetch(`${BASE}/api/recruitment/jobs/${id}/applicants`, { method: "POST", body, headers: { cookie: m.cookie }, redirect: "manual" });
    r = await upload(fd);
    const walk = await db.recApplicant.findFirst({ where: { jobId: id, name: "ZZ Walk In" }, include: { files: true, events: true } });
    ok(r.status === 200 && walk && walk.email === "zz-walkin@example.test" && walk.source === "referral" && walk.files.length === 1 && walk.addedById === member.id && walk.events[0].kind === "added" && walk.deleteAfter, "added by hand with a CV, at New, logged");
    const fd2 = new FormData(); fd2.append("name", "ZZ No Email"); fd2.append("email", "nope");
    r = await upload(fd2);
    ok(r.status === 400, "adding needs a proper email");

    // Log
    const log = await (await m(`/api/recruitment/applicants/${p2.id}/log`)).json();
    ok(log.log.length >= 4 && log.log[0].kind === "requalified" && log.log.at(-1).kind === "applied" && log.log.some(l => l.who), "every move is in the applicant's log, newest first, with who did it");

    // The list across jobs
    let list = await (await m(`/api/recruitment/applicants?job=${id}`)).json();
    ok(list.total === 4 && list.jobs.some(j => j.id === id), "the list: all of this job's applicants");
    list = await (await m(`/api/recruitment/applicants?job=${id}&source=indeed&consent=any`)).json();
    ok(list.total === 1 && list.rows[0].name === "ZZ Person 3" && list.rows[0].stage === "New", "filtered by source and consent");
    list = await (await m(`/api/recruitment/applicants?job=${id}&q=walk`)).json();
    ok(list.total === 1, "searched by name");
    r = await m(`/api/recruitment/applicants?job=${id}&format=csv`);
    const csv = await r.text();
    ok(r.headers.get("content-type").includes("text/csv") && csv.includes("ZZ Person 1") && csv.split("\r\n").length === 5 && csv.includes("Disqualified because"), "exported to CSV");
    ok((await fl("/api/recruitment/applicants")).status === 403, "freelancers can't list applicants");

    // Email templates: admins only
    r = await m("/api/recruitment/email-templates", { method: "POST", body: JSON.stringify({ name: "ZZ T", kind: "general", subject: "s", body: "b" }) });
    ok(r.status === 403, "only admins add email templates");
    r = await a("/api/recruitment/email-templates", { method: "POST", body: JSON.stringify({ name: "ZZ T", kind: "general", subject: "ZZ s", body: "ZZ b", companyId: tws.id }) });
    const tid = (await r.json()).id; made.templates.push(tid);
    ok(r.status === 200 && tid, "an admin adds one");
    b = await (await m(`/api/recruitment/jobs/${id}/board`)).json();
    ok(b.templates.some(t => t.id === tid), "it's offered on a TWS job's board");
    ok((await a(`/api/recruitment/email-templates/${tid}`, { method: "PUT", body: JSON.stringify({ name: "ZZ T2", kind: "general", subject: "ZZ s", body: "ZZ b" }) })).status === 200 && (await db.recEmailTemplate.findUnique({ where: { id: tid } })).name === "ZZ T2", "and changes it");
    ok((await a(`/api/recruitment/email-templates/${tid}`, { method: "DELETE" })).status === 200 && !(await db.recEmailTemplate.findUnique({ where: { id: tid } })), "and deletes it");

    // Pages
    for (const path of [`/recruitment/jobs/${id}/board`, `/recruitment/applicants?job=${id}`, "/recruitment/settings"]) {
      r = await m(path);
      const html = await r.text();
      ok(r.status === 200 && !html.includes("Application error"), `${path.split("?")[0]} opens`);
    }
  } finally {
    if (made.templates.length) await db.recEmailTemplate.deleteMany({ where: { id: { in: made.templates } } });
    if (made.jobs.length) await db.recJob.deleteMany({ where: { id: { in: made.jobs } } });
  }
});
