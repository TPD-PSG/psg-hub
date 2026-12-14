import { run, BASE } from "./lib.mjs";

// Recruitment, stage 4 (10 Dec 2026): the applicant's record (details, experience, documents, comments,
// tasks, team messages), scorecards scored on your own before you see others', interviews booked from
// the interviewers' calendars or by the applicant on their booking link (one pick only), the job's
// hiring team and stage actions (the task stage sends the brief), and the interview on the Hub calendar.
// No email leaves: every address is .test.
export default () => run("recruitment-record", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const made = { jobs: [] };
  try {
    const core = await import("../lib/recruitmentCore.ts");
    const crit = ["Skill", "Safety"];
    ok("error" in core.checkScorecard(crit, { ratings: [{ c: "Skill", s: 4 }], overall: 4, recommend: "yes" }), "a scorecard needs every heading");
    ok("error" in core.checkScorecard(crit, { ratings: [{ c: "Skill", s: 6 }, { c: "Safety", s: 3 }], overall: 4, recommend: "yes" }), "scores are 1 to 5");
    ok(core.checkScorecard(crit, { ratings: [{ c: "Skill", s: 4 }, { c: "Safety", s: 3 }], overall: 4, recommend: "maybe", note: " ok " }).ok?.note === "ok", "a full scorecard passes");
    const v = core.visibleScorecards([{ userId: 1 }, { userId: 2 }], 3);
    ok(v.mine === null && v.others === null && v.count === 2 && core.visibleScorecards([{ userId: 1 }, { userId: 3 }], 3).others.length === 1, "you see others' scores only after sending yours");
    // One time, written twice (two Date.now() calls could fall a millisecond apart and look like two times)
    const tomorrow = new Date(Date.now() + 86400e3).toISOString();
    ok("error" in core.checkSlots([new Date(Date.now() - 3600e3).toISOString()]) && "error" in core.checkSlots([]) && core.checkSlots([tomorrow, tomorrow]).ok.length === 1, "interview times: in the future, no repeats");
    ok(core.parseStageActions("{}").task.scorecard === true && core.parseStageActions('{"new":{"emailTeam":true}}').task === undefined, "starting stage actions apply only until the job saves its own");
    ok(core.parseCriteria(null).length === 5 && core.parseCriteria('["A"," ","A","B"]').join() === "A,B", "scorecard headings: defaults, blanks and repeats dropped");
    const ics = core.interviewIcs({ id: 7, seq: 1, title: "Interview: TWS", start: new Date("2027-01-04T10:00:00Z"), lengthMins: 60, location: "Unit 2, Stoke", description: "x" });
    ok(ics.includes("UID:psg-rec-interview-7@psg-hub") && ics.includes("DTEND:20270104T110000Z") && ics.includes("LOCATION:Unit 2\\, Stoke"), "the calendar file has its own id and the right end");
    ok(core.parseExperience([{ role: "Carpenter", company: "ZZ" }, { note: "no role" }]).length === 1, "experience needs a role or company");

    const m = await login(member.email), a = await login(admin.email), fl = await login(freelancer.email);
    const tws = await db.recCompany.findUnique({ where: { code: "TWS" } });
    let r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Record carpenter", advert: "ZZ", closingDate: new Date(Date.now() + 9 * 86400e3).toISOString().slice(0, 10) }) });
    const jobId = (await r.json()).id; made.jobs.push(jobId);
    const p = await db.recApplicant.create({ data: { jobId, name: "ZZ Rec Person", email: "zz-record@example.test", answers: JSON.stringify([{ q: "Licence?", a: "Yes" }]), events: { create: { kind: "applied", toStage: "new", text: "Applied" } } } });
    const act = body => m(`/api/recruitment/applicants/${p.id}/actions`, { method: "POST", body: JSON.stringify(body) });
    const rec = async (who = m) => (await who(`/api/recruitment/applicants/${p.id}`)).json();

    let x = await rec();
    ok(x.name === "ZZ Rec Person" && x.answers[0].a === "Yes" && x.job.criteria.length === 5 && x.log.length === 1, "the record: details, answers, the job's headings, the log");
    ok((await fl(`/api/recruitment/applicants/${p.id}`)).status === 403, "freelancers can't open a record");
    ok((await m(`/api/recruitment/applicants/${p.id}`, { method: "PUT", body: JSON.stringify({ phone: "07700 900111", experience: [{ role: "Carpenter", company: "ZZ Scenic", from: "2020", to: "2024" }] }) })).status === 200, "phone and experience saved");
    x = await rec();
    ok(x.phone === "07700 900111" && x.experience[0].company === "ZZ Scenic" && x.log[0].text.includes("experience"), "and logged");

    // Comments, tasks, team
    ok((await act({ action: "comment", text: "ZZ strong portfolio" })).status === 200, "a comment added");
    x = await rec();
    const cid = x.comments[0].id;
    ok(x.comments[0].mine && x.comments[0].text === "ZZ strong portfolio", "shown as yours");
    ok((await act({ action: "delete_comment", commentId: cid })).status === 200 && (await rec()).comments.length === 0, "and deleted by you");
    ok((await act({ action: "task", title: "ZZ Chase references", dueAt: "2027-01-10", assigneeId: admin.id })).status === 200, "a task for someone else");
    ok((await db.notification.count({ where: { userId: admin.id, link: `/recruitment/applicants/${p.id}` } })) >= 1, "they're told about it");
    x = await rec();
    const tid = x.tasks[0].id;
    ok((await act({ action: "task_update", taskId: tid, done: true })).status === 200 && (await rec()).tasks[0].done, "the task ticked off");
    r = await act({ action: "team", text: "ZZ have a look" });
    ok(r.status === 400 && (await r.json()).error.includes("hiring team"), "no team yet: asked to add one");
    ok((await m(`/api/recruitment/jobs/${jobId}/setup`, { method: "PUT", body: JSON.stringify({ teamIds: [admin.id], criteria: ["Joinery", "Safety"], taskBrief: "ZZ Build a small flat from the drawing." }) })).status === 200, "the job's hiring team, headings and task brief saved");
    r = await act({ action: "team", text: "ZZ have a look" });
    ok(r.status === 200 && (await r.json()).told === 1, "the hiring team messaged");

    // Documents
    const fd = new FormData(); fd.append("kind", "other"); fd.append("file", new Blob(["%PDF-1.4 ZZ cert"], { type: "application/pdf" }), "zz-cert.pdf");
    r = await fetch(`${BASE}/api/recruitment/applicants/${p.id}/actions`, { method: "POST", body: fd, headers: { cookie: m.cookie }, redirect: "manual" });
    x = await rec();
    ok(r.status === 200 && x.files.length === 1 && x.files[0].name === "zz-cert.pdf", "a document added");
    const bad = new FormData(); bad.append("file", new Blob(["MZ"], { type: "application/x-msdownload" }), "zz.exe");
    ok((await fetch(`${BASE}/api/recruitment/applicants/${p.id}/actions`, { method: "POST", body: bad, headers: { cookie: m.cookie }, redirect: "manual" })).status === 400, "a program file is turned away");
    ok((await act({ action: "delete_file", fileId: x.files[0].id })).status === 200 && (await rec()).files.length === 0, "and removed");

    // Scorecards: on your own first
    const card = (s, rec) => ({ action: "score", stage: "new", ratings: [{ c: "Joinery", s }, { c: "Safety", s }], overall: s, recommend: rec });
    ok((await a(`/api/recruitment/applicants/${p.id}/actions`, { method: "POST", body: JSON.stringify(card(5, "yes")) })).status === 200, "the admin scores");
    x = await rec();
    ok(x.scores[0].count === 1 && x.scores[0].mine === null && x.scores[0].others === null, "the member can't see it before scoring");
    ok((await act({ ...card(3, "maybe"), ratings: [{ c: "Joinery", s: 3 }] })).status === 400, "a scorecard missing a heading is refused");
    ok((await act(card(3, "maybe"))).status === 200, "the member scores");
    x = await rec();
    ok(x.scores[0].mine.overall === 3 && x.scores[0].others.length === 1 && x.scores[0].others[0].overall === 5, "now they see both");
    ok((await act(card(4, "yes"))).status === 200 && (await db.recScorecard.count({ where: { applicantId: p.id } })) === 2, "changing yours doesn't add another");

    // Stage actions: the task stage emails the brief (not sent: .test) and asks the team for scorecards
    const tpl = await db.recEmailTemplate.findFirst({ where: { name: "Practical task" } });
    ok(!!tpl, "the Practical task email is there to start from");
    ok((await m(`/api/recruitment/jobs/${jobId}/setup`, { method: "PUT", body: JSON.stringify({ actions: { task: { emailTemplateId: tpl.id, emailTeam: false, scorecard: true } } }) })).status === 200, "the task stage set to email the brief");
    const setup = await (await m(`/api/recruitment/jobs/${jobId}/setup`)).json();
    ok(setup.actions.task.emailTemplateId === tpl.id && setup.actions.interview.scorecard === false, "saved for every stage (others now off)");
    const before = await db.notification.count({ where: { userId: admin.id } });
    r = await m(`/api/recruitment/jobs/${jobId}/applicants`, { method: "POST", body: JSON.stringify({ action: "move", ids: [p.id], to: "task" }) });
    const lastMail = await db.recApplicantEvent.findFirst({ where: { applicantId: p.id, kind: "emailed" }, orderBy: { id: "desc" } });
    ok(r.status === 200 && lastMail?.text.includes("on reaching Practical task/tests") && lastMail.text.includes("with the task brief"), "moving to the task stage sends the brief (logged)");
    ok((await db.notification.count({ where: { userId: admin.id } })) > before, "and asks the team for scorecards");

    // Interviews
    const when = d => new Date(Date.now() + d * 86400e3).toISOString().replace(/:\d\d\.\d+Z$/, ":00.000Z");
    r = await act({ action: "interview", mode: "book", interviewerIds: [], times: [when(3)] });
    ok(r.status === 400, "an interview needs interviewers");
    r = await act({ action: "interview", mode: "book", interviewerIds: [freelancer.id], times: [when(3)] });
    ok(r.status === 400, "interviewers must be staff");
    r = await act({ action: "interview", mode: "book", interviewerIds: [member.id, admin.id], times: [when(3), when(4)] });
    ok(r.status === 400, "booking straight away takes one time");
    r = await act({ action: "interview", mode: "book", title: "Interview", lengthMins: 60, whereKind: "in_person", whereText: "ZZ Unit 2", interviewerIds: [member.id, admin.id], times: [when(3)] });
    ok(r.status === 200 && (await r.json()).booked, "booked for one time");
    const busy = await (await m(`/api/recruitment/busy?ids=${admin.id}&from=${when(2)}&to=${when(5)}`)).json();
    ok(busy.busy.some(b => b.what === "Interview" && b.userId === admin.id), "it shows as busy for the interviewers");
    const cal = await (await a("/api/calendar")).json();
    ok(cal.some(e => e.id.startsWith("rec-interview-") && e.title.includes("ZZ Rec Person")), "and on the interviewer's Hub calendar");
    r = await act({ action: "interview", mode: "offer", title: "Culture-fit meeting", lengthMins: 30, whereKind: "teams", interviewerIds: [member.id], times: [when(6), when(7)] });
    const offered = await r.json();
    ok(r.status === 200 && !offered.booked && offered.link.includes("/interview/"), "times offered with a booking link");
    const code = offered.link.split("/interview/")[1];
    const pub = await (await fetch(`${BASE}/api/careers/interview/${code}`)).json();
    ok(pub.slots.length === 2 && pub.job === "ZZ Record carpenter" && !("email" in pub) && !("interviewerIds" in pub), "the link shows only the times, nothing private");
    ok((await fetch(`${BASE}/interview/${code}`)).status === 200, "the booking page opens without signing in");
    ok((await fetch(`${BASE}/api/careers/interview/${code}`, { method: "POST", body: JSON.stringify({ slotId: 999999 }), headers: { "Content-Type": "application/json", "x-forwarded-for": "10.7.7.7" } })).status === 400, "a time that wasn't offered is refused");
    const [s1, s2] = pub.slots.map(s => s.id);
    const [b1, b2] = await Promise.all([s1, s2].map(id => fetch(`${BASE}/api/careers/interview/${code}`, { method: "POST", body: JSON.stringify({ slotId: id }), headers: { "Content-Type": "application/json", "x-forwarded-for": "10.7.7.8" } })));
    ok([b1.status, b2.status].sort().join() === "200,409", "two picks at once: only one books");
    const after = await (await fetch(`${BASE}/api/careers/interview/${code}`)).json();
    ok(after.status === "booked" && after.booked && after.slots.length === 0, "the link now shows the booked time");
    x = await rec();
    const booked = x.interviews.find(i => i.title === "Culture-fit meeting");
    ok(booked.status === "booked" && x.log.some(l => l.text.includes("they chose the time")), "booked on the record, and logged");
    ok((await act({ action: "cancel_interview", interviewId: booked.id })).status === 200 && (await fetch(`${BASE}/api/careers/interview/${code}`).then(r => r.json())).status === "cancelled", "cancelled: the link says so");
    ok((await fetch(`${BASE}/api/careers/interview/not-a-real-code-zz`)).status === 404, "a made-up link finds nothing");

    // Pages
    for (const path of [`/recruitment/applicants/${p.id}`, `/recruitment/jobs/${jobId}/board`]) {
      r = await m(path);
      const html = await r.text();
      ok(r.status === 200 && !html.includes("Application error") && html.includes("ZZ Rec"), `${path.replace(/\d+/, "[id]")} opens`);
    }

    // An admin can delete an applicant now (14 Dec): not a member, not someone hired
    ok((await m(`/api/recruitment/applicants/${p.id}`, { method: "DELETE" })).status === 403, "a member can't delete an applicant");
    const logged = await db.recDeletionLog.count({ where: { rule: "by_hand" } });
    ok((await a(`/api/recruitment/applicants/${p.id}`, { method: "DELETE" })).status === 200 && !(await db.recApplicant.findUnique({ where: { id: p.id } })), "an admin deletes them, record and all");
    ok((await db.recDeletionLog.count({ where: { rule: "by_hand" } })) === logged + 1, "counted in the deletion log");
    ok((await a(`/api/recruitment/applicants/${p.id}`, { method: "DELETE" })).status === 404, "gone");
  } finally {
    if (made.jobs.length) await db.recJob.deleteMany({ where: { id: { in: made.jobs } } });
  }
});
