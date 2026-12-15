import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { flagsOf, houseLine, sectionsOf, shortFlag } from "../mobile/src/lib/showReports.ts";

// PSG Hub phone app, stage 7m (11 Dec 2026): show reports and recruitment on the phone.
// Show reports: the show's home counts them (and the latest one's flags) for people who see the Reports
// section; the list, flags, writing one and the original file use the Hub's own routes. Recruitment: the
// phone's home lists open jobs (mine first) with counts and my tasks; a job's board says which stages email
// the applicant; an applicant can be moved (stage emails never go to .test addresses), scored, commented on,
// messaged about, disqualified with no email, and brought back, all through the Hub's /api/recruitment routes.
// Own test data (example.test, "ZZ RR"), removed at the end.
export default () => run("app-recruit-reports", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");

  // ── The app's own helpers ──
  const notes = "Show went well.\n**Timings**\nUp 19:32, down 22:05\n**Technical – Sound**\nRF 4 dropped in Act 2\n**Covers & Absences**\n";
  const secs = sectionsOf(notes);
  ok(secs.length === 3 && secs[0].heading === null && secs[1].heading === "Timings" && secs[2].body === "RF 4 dropped in Act 2", "a report's notes split into sections (empty ones left out)");
  ok(flagsOf({ flags: '["H&S"]' }).length === 1 && flagsOf({ flags: "nonsense" }).length === 0 && flagsOf({ flags: null }).length === 0, "flags read safely");
  ok(houseLine({ attendance: 812, houseCapacity: 1100 }) === "812 of 1,100 (74%)" && houseLine({ attendance: 90, houseCapacity: null }) === "90" && houseLine({ attendance: null, houseCapacity: 5 }) === null, "the house in words");
  ok(shortFlag("Health & Safety / Incidents") === "H&S" && shortFlag("Sound") === "Sound", "long flag names shortened for chips");

  const tag = crypto.randomBytes(4).toString("hex");
  const made = { users: [], prod: null, company: null };
  try {
    const user = (k, role, perms) => db.user.create({ data: { email: `app-rr-${k}-${tag}@example.test`, name: `ZZ RR ${k} ${tag}`, role, passwordHash: "x", permissions: perms ? JSON.stringify(perms) : null } });
    const dee = await user("dee", "member", { modules: ["productions", "recruitment"], allProductions: false });
    const pat = await user("pat", "member", { modules: ["productions", "recruitment"], allProductions: false });
    const sam = await user("sam", "member", { modules: ["productions", "recruitment"], allProductions: false, hiddenSections: ["reports"] });
    const fay = await user("fay", "freelancer", null);
    const noRec = await user("norec", "member", { modules: ["productions"], allProductions: false }); // Recruitment unticked (15 Dec 2026)
    made.users.push(dee.id, pat.id, sam.id, fay.id, noRec.id);

    // ── A show with two reports, Dee and Sam on its team (Sam can't see Reports) ──
    const prod = await db.production.create({ data: { name: `ZZ RR Show ${tag}`, type: "musical", status: "in-production", startDate: new Date() } });
    made.prod = prod.id;
    for (const u of [dee, sam]) await db.productionTeam.create({ data: { productionId: prod.id, userId: u.id } });
    const r1 = await db.showReport.create({ data: { productionId: prod.id, reportDate: new Date("2026-12-09T12:00:00Z"), performanceNumber: 80, notes: "**Sound**\nAll fine" } });
    const r2 = await db.showReport.create({ data: { productionId: prod.id, reportDate: new Date("2026-12-10T12:00:00Z"), performanceNumber: 81, attendance: 812, houseCapacity: 1100, notes, flags: JSON.stringify(["Technical – Sound"]), rawPdf: Buffer.from("%PDF-1.4 ZZ RR").toString("base64"), emailSubject: "Show report 81.pdf" } });

    const phone = async (u, code) => {
      await db.appSignInCode.create({ data: { email: u.email, codeHash: sha(`${u.email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email: u.email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const d = await phone(dee, "418203"), p = await phone(pat, "627114"), s = await phone(sam, "903251"), f = await phone(fay, "350978");

    let home = await json(await d(`/api/staff-app/shows/${prod.id}`));
    ok(home.reports?.count === 2 && home.reports.latest?.id === r2.id && home.reports.latest.number === 81 && home.reports.latest.flags === 1, "the show's home counts its reports, with the latest one's flags");
    const sh = await json(await s(`/api/staff-app/shows/${prod.id}`));
    ok(sh.name && sh.reports === null && (await s(`/api/productions/${prod.id}/show-reports`)).status === 403, "someone who can't see Reports gets no reports on the show, and the list says no");
    let list = await json(await d(`/api/productions/${prod.id}/show-reports`));
    ok(Array.isArray(list) && list[0]?.id === r2.id && list[0].rawPdf === true && list[1].rawPdf === false && list[0].houseCapacity === 1100, "the list, newest show first, says which have the original file");
    const pdf = await d(`/api/show-reports/${r2.id}/pdf`);
    ok(pdf.status === 200 && (await pdf.text()).startsWith("%PDF") && (await d(`/api/show-reports/${r1.id}/pdf`)).status === 404, "the original opens; one with no file says so");
    let fl = await json(await d(`/api/show-reports/${r2.id}/flags`, { flags: ["Technical – Sound", "Covers & Absences"] }, "PATCH"));
    ok(fl.flags?.length === 2, "flag a section");
    fl = await json(await d(`/api/show-reports/${r2.id}/flags`, { flags: ["Covers & Absences"] }, "PATCH"));
    ok(fl.flags?.length === 1 && fl.flags[0] === "Covers & Absences", "and clear one");
    ok((await s(`/api/show-reports/${r2.id}/flags`, { flags: [] }, "PATCH")).status === 403, "not without the Reports section");
    const w = await d(`/api/productions/${prod.id}/show-reports`, { reportDate: "2026-12-11", venue: "ZZ Playhouse", performance: "Evening 7:30pm", attendance: "640", notes: "**Wardrobe**\nZip went on Cinderella's dress" });
    const wr = await json(w);
    ok(w.status === 201 && wr.attendance === 640 && wr.createdByUser?.id === dee.id, "write a report from the phone");
    home = await json(await d(`/api/staff-app/shows/${prod.id}`));
    ok(home.reports.count === 3 && home.reports.latest.id === wr.id && home.reports.latest.flags === 0, "it's now the latest");

    // ── Recruitment: a company of our own, a job with Dee as hiring manager and Pat on the team ──
    const co = await db.recCompany.create({ data: { code: `ZZ${tag}`, name: `ZZ RR Company ${tag}`, sortOrder: 99 } });
    made.company = co.id;
    const tpl = await db.recEmailTemplate.create({ data: { companyId: co.id, name: `ZZ RR phone screen ${tag}`, subject: "A quick call", body: "Hi {name}" } });
    const job = await db.recJob.create({ data: {
      companyId: co.id, slug: `zz-rr-${tag}`, title: `ZZ RR Rigger ${tag}`, closingDate: new Date(Date.now() + 20 * 86400e3), advert: "ZZ", approval: "approved", visibility: "internal",
      hiringManagerId: dee.id, teamIds: JSON.stringify([pat.id]),
      stageActions: JSON.stringify({ phone_screen: { emailTemplateId: tpl.id, emailTeam: false, scorecard: false }, interview: { emailTemplateId: null, emailTeam: true, scorecard: true } }),
    } });
    const other = await db.recJob.create({ data: { companyId: co.id, slug: `zz-rr-x-${tag}`, title: `ZZ RR Driver ${tag}`, closingDate: new Date(Date.now() + 20 * 86400e3), advert: "ZZ", approval: "approved", visibility: "internal" } });
    const ann = await db.recApplicant.create({ data: { jobId: job.id, name: `ZZ RR Ann ${tag}`, email: `app-rr-ann-${tag}@example.test`, stage: "new", answers: JSON.stringify([{ q: "Got a CSCS card?", a: "Yes" }]) } });
    const ben = await db.recApplicant.create({ data: { jobId: job.id, name: `ZZ RR Ben ${tag}`, email: `app-rr-ben-${tag}@example.test`, stage: "cv_review" } });
    const cv = await db.recApplicantFile.create({ data: { applicantId: ann.id, kind: "cv", name: "Ann CV.pdf", mime: "application/pdf", size: 14, fileData: Buffer.from("%PDF-1.4 ZZ CV").toString("base64") } });
    const task = await db.recTask.create({ data: { applicantId: ann.id, title: `ZZ RR ring Ann's referee ${tag}`, assigneeId: dee.id, createdById: pat.id } });

    let rh = await json(await d("/api/staff-app/recruitment"));
    const mineIdx = rh.jobs?.findIndex(j => j.id === job.id), otherIdx = rh.jobs?.findIndex(j => j.id === other.id);
    const rj = rh.jobs?.[mineIdx];
    ok(rj?.mine === true && rj.active === 2 && rj.fresh === 1 && rh.jobs[otherIdx]?.mine === false && mineIdx < otherIdx, "open jobs, mine first, with applicants in progress and new");
    ok(rh.tasks?.some(t => t.id === task.id && t.applicantId === ann.id && t.job === job.title), "my recruitment tasks");
    ok((await f("/api/staff-app/recruitment")).status === 403, "freelancers can't");
    const nr = await phone(noRec, "514772");
    ok((await nr("/api/staff-app/recruitment")).status === 403, "staff with Recruitment unticked in Admin › Users can't either");
    const ph = await json(await p("/api/staff-app/recruitment"));
    ok(ph.jobs?.find(j => j.id === job.id)?.mine === true && !ph.tasks?.some(t => t.id === task.id), "Pat (on the team) sees it as theirs, without Dee's task");

    const board = await json(await d(`/api/staff-app/recruitment?job=${job.id}`));
    ok(board.job?.id === job.id && board.applicants?.length === 2 && board.applicants.find(a => a.id === ann.id)?.cvId === cv.id && board.stages?.length === 10, "a job's board: its applicants (with a CV) and stages");
    ok(board.emails?.phone_screen === tpl.name && !board.emails.interview && board.scorecards?.includes("interview") && board.templates === undefined, "which stages email the applicant, and which ask for scorecards");
    ok((await d("/api/staff-app/recruitment?job=999999999")).status === 404, "a job that isn't there");

    let a = await json(await d(`/api/recruitment/applicants/${ann.id}`));
    ok(a.name === ann.name && a.answers?.[0]?.a === "Yes" && a.files?.[0]?.id === cv.id && a.job?.criteria?.length === 5 && a.job.team.some(x => x.id === pat.id), "an applicant: answers, CV, scorecard headings, hiring team");
    const cvRes = await d(`/api/recruitment/files/${cv.id}`);
    ok(cvRes.status === 200 && (await cvRes.text()).startsWith("%PDF"), "their CV opens");

    // Move to the phone screen: the stage's email isn't sent to a .test address, and the log says so
    let r = await d(`/api/recruitment/jobs/${job.id}/applicants`, { action: "move", ids: [ann.id], to: "phone_screen" });
    a = await json(await d(`/api/recruitment/applicants/${ann.id}`));
    ok(r.status === 200 && a.stage === "phone_screen" && a.log.some(x => x.kind === "emailed" && /not sent/.test(x.text)), "move to Phone screen (its email isn't sent to a test address)");
    r = await d(`/api/recruitment/jobs/${job.id}/applicants`, { action: "move", ids: [ann.id], to: "interview" });
    ok(r.status === 200 && (await db.notification.count({ where: { userId: pat.id, title: { contains: "please add your scorecard" } } })) === 1, "on to Interview: the rest of the team is asked for a scorecard");

    // Scorecards: all headings needed; Pat sees Dee's only after sending theirs
    const criteria = a.job.criteria;
    r = await d(`/api/recruitment/applicants/${ann.id}/actions`, { action: "score", stage: "interview", ratings: [{ c: criteria[0], s: 4 }], overall: 4, recommend: "yes" });
    ok(r.status === 400, "a scorecard needs every heading");
    r = await d(`/api/recruitment/applicants/${ann.id}/actions`, { action: "score", stage: "interview", ratings: criteria.map(c => ({ c, s: 4 })), overall: 4, recommend: "yes", note: "ZZ strong" });
    a = await json(await d(`/api/recruitment/applicants/${ann.id}`));
    const ds = a.scores?.find(x => x.stage === "interview");
    ok(r.status === 200 && ds?.mine?.overall === 4 && ds.count === 1, "Dee's scorecard saved");
    let pa = await json(await p(`/api/recruitment/applicants/${ann.id}`));
    ok(pa.scores?.find(x => x.stage === "interview")?.others === null, "Pat can't see it before scoring");
    await p(`/api/recruitment/applicants/${ann.id}/actions`, { action: "score", stage: "interview", ratings: criteria.map(c => ({ c, s: 3 })), overall: 3, recommend: "maybe" });
    pa = await json(await p(`/api/recruitment/applicants/${ann.id}`));
    ok(pa.scores?.find(x => x.stage === "interview")?.others?.[0]?.overall === 4, "and can once theirs is in");

    // Comment, message the team, tick the task
    r = await d(`/api/recruitment/applicants/${ann.id}/actions`, { action: "comment", text: "ZZ RR good on the phone" });
    ok(r.status === 200 && (await json(await d(`/api/recruitment/applicants/${ann.id}`))).comments?.[0]?.text === "ZZ RR good on the phone", "add a comment");
    const tm = await json(await d(`/api/recruitment/applicants/${ann.id}/actions`, { action: "team", text: "ZZ RR second interview?" }));
    ok(tm.told === 1 && (await db.notification.count({ where: { userId: pat.id, title: { contains: "ZZ RR second interview?" } } })) === 1, "message the hiring team (Pat, not Dee)");
    r = await d(`/api/recruitment/applicants/${ann.id}/actions`, { action: "task_update", taskId: task.id, done: true });
    rh = await json(await d("/api/staff-app/recruitment"));
    ok(r.status === 200 && !rh.tasks.some(t => t.id === task.id), "tick the task off");

    // Disqualify with no email, then bring back
    r = await d(`/api/recruitment/jobs/${job.id}/applicants`, { action: "disqualify", ids: [ben.id], reason: "Not enough experience" });
    ok(r.status === 400, "disqualifying needs No email (or an email) said");
    r = await d(`/api/recruitment/jobs/${job.id}/applicants`, { action: "disqualify", ids: [ben.id], reason: "Not enough experience", email: "none" });
    let b = await json(await d(`/api/recruitment/applicants/${ben.id}`));
    ok(r.status === 200 && b.status === "disqualified" && b.reason === "Not enough experience" && b.log.some(x => /No email sent/.test(x.text)), "disqualify, no email");
    rh = await json(await d("/api/staff-app/recruitment"));
    ok(rh.jobs.find(j => j.id === job.id)?.active === 1, "the job's count goes down");
    r = await d(`/api/recruitment/jobs/${job.id}/applicants`, { action: "move", ids: [ben.id], to: "cv_review" });
    b = await json(await d(`/api/recruitment/applicants/${ben.id}`));
    ok(r.status === 200 && b.status === "active" && b.stage === "cv_review", "and bring them back");
    ok((await f(`/api/recruitment/applicants/${ann.id}`)).status === 403, "freelancers can't open an applicant");
  } finally {
    if (made.company) {
      await db.recJob.deleteMany({ where: { companyId: made.company } });
      await db.recEmailTemplate.deleteMany({ where: { companyId: made.company } });
      await db.recCompany.delete({ where: { id: made.company } });
    }
    if (made.prod) await db.production.delete({ where: { id: made.prod } }).catch(() => {});
    const users = made.users;
    if (users.length) {
      await db.notification.deleteMany({ where: { userId: { in: users } } });
      await db.appSignInCode.deleteMany({ where: { email: { contains: `-${tag}@example.test` } } });
      await db.appDevice?.deleteMany?.({ where: { userId: { in: users } } }).catch(() => {});
      await db.user.deleteMany({ where: { id: { in: users } } });
    }
  }
});
